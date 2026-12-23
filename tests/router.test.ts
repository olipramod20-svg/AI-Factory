import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { Model } from "../lib/ai/types";
import type { Database, Statement } from "../lib/db/types";
import { classify, validateTask } from "../lib/ai/router/classifier";
import { selectCandidates } from "../lib/ai/router/selection";
import { executeRoute } from "../lib/ai/router/engine";
import { defaultConfig, ProviderFailure, type InferenceAdapter, type ProviderHealth, type QuotaSnapshot, type TaskRequest, type FailureCategory } from "../lib/ai/router/types";
import { estimatedUsage, normalizeUsage, reportedQuota, unknownQuota } from "../lib/ai/router/quota";
import { RoutingHistoryRepository, effectiveConfig, parseConfig } from "../lib/ai/router/history";
import { handleApi } from "../lib/api/handler";

function model(id: string, providerId = id): Model {
  return { id, providerId, modelKey:id, name:id, version:null, description:"Test fixture",
    capabilities:["text","coding"], inputModalities:["text"], outputModalities:["text"],
    contextWindow:8192,maxOutputTokens:2048,streaming:true,toolCalling:true,structuredOutput:true,
    availability:"available",freeTierStatus:"verified_free",verificationStatus:"verified",verifiedAt:"2026-12-23",
    rateLimits:null,sourceUrl:"https://example.test" };
}
const health: ProviderHealth = { connection:"connected",successes:8,failures:2,timeouts:0,rateLimits:0,
  averageLatencyMs:1000,lastSuccessAt:null,lastFailureAt:null,cooldownUntil:null };
const usage = { inputTokens:10,outputTokens:20,totalTokens:30,source:"provider" as const };
function adapter(id: string, outcome: "ok" | FailureCategory = "ok"): InferenceAdapter {
  return { providerId:id, modes:["text","stream"], invoke:vi.fn(async () => {
    if (outcome !== "ok") throw new ProviderFailure(outcome);
    return { mode:"text" as const, output:"Result", usage };
  }) };
}
function context(models: Model[], adapters: InferenceAdapter[]) {
  return { models, adapters:new Map(adapters.map(a => [a.providerId,a])),
    health:new Map(adapters.map(a => [a.providerId,{ ...health }])), quotas:new Map<string,QuotaSnapshot>() };
}
const task: TaskRequest = { task:"Implement a React website", maxOutputTokens:100 };
const config = { ...defaultConfig, backoffMs:0, timeoutMs:20 };
function database(): Database {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of ["0001_foundation","0002_model_registry","0003_registry_seed","0004_routing"])
    sqlite.exec(readFileSync("migrations/" + file + ".sql","utf8"));
  return { prepare(sql: string): Statement {
    let values: (string | number | null)[] = [];
    const s: Statement = {
      bind(...v) { values=v; return s; },
      async first<T>() { return (sqlite.prepare(sql).get(...values) ?? null) as T | null; },
      async all<T>() { return { results:sqlite.prepare(sql).all(...values) as T[] }; },
      async run() { return sqlite.prepare(sql).run(...values); }
    };
    return s;
  } };
}
describe("classification and selection", () => {
  it("classifies deterministically and validates input", () => {
    expect(classify(task).category).toBe("coding");
    expect(classify({ task:"Analyze this photo" }).capabilities).toContain("image_understanding");
    expect(classify({ task:"Generate an image" }).outputModalities).toContain("image");
    expect(classify({ task:"Summarize notes" }).category).toBe("summarization");
    expect(() => validateTask({ task:"", inputTokens:-1 })).toThrow();
    expect(() => validateTask({ task:"Hi", requiredCapabilities:["unknown"] })).toThrow();
    expect(() => validateTask({ task:"x".repeat(8001) })).toThrow();
  });
  it("excludes missing capabilities, free access, context, and connections", () => {
    const models = [model("ok"),{ ...model("paid"),freeTierStatus:"paid_only" as const },
      { ...model("small"),contextWindow:10 },{ ...model("missing"),capabilities:["text" as const] },model("offline")];
    const ctx = context(models,models.slice(0,4).map(m => adapter(m.providerId)));
    const candidates = selectCandidates(task,classify(task),ctx,config);
    expect(candidates.filter(c => c.eligible).map(c => c.model.id)).toEqual(["ok"]);
    expect(candidates.find(c => c.model.id === "offline")?.reasons).toContain("Provider is not connected");
    expect(selectCandidates({ task:"Analyze this photo" },classify({ task:"Analyze this photo" }),ctx,config).every(c => !c.eligible)).toBe(true);
  });
  it("ranks observed latency and reliability and honors cooldown", () => {
    const ctx = context([model("a"),model("b")],[adapter("a"),adapter("b")]);
    ctx.health.set("b",{ ...health,averageLatencyMs:10000,successes:1,failures:9 });
    expect(selectCandidates(task,classify(task),ctx,config)[0].model.id).toBe("a");
    ctx.health.set("a",{ ...health,cooldownUntil:new Date(Date.now()+60000).toISOString() });
    expect(selectCandidates(task,classify(task),ctx,config).find(c => c.model.id === "a")?.eligible).toBe(false);
  });
  it("treats reported quota as a hard limit until reset and estimates as unknown", () => {
    const ctx = context([model("a")],[adapter("a")]);
    ctx.quotas.set("a",reportedQuota({ remainingRequests:0,resetAt:new Date(Date.now()+60000).toISOString() }));
    expect(selectCandidates(task,classify(task),ctx,config)[0].eligible).toBe(false);
    ctx.quotas.set("a",reportedQuota({ remainingRequests:0,resetAt:"2000-01-01T00:00:00Z" }));
    expect(selectCandidates(task,classify(task),ctx,config)[0].eligible).toBe(true);
    ctx.quotas.set("a",{ ...unknownQuota(),source:"estimate",remainingRequests:0 });
    expect(selectCandidates(task,classify(task),ctx,config)[0].eligible).toBe(true);
    expect(estimatedUsage(8)).toEqual({ inputTokens:2,outputTokens:null,totalTokens:null,source:"estimate" });
    expect(normalizeUsage(undefined).totalTokens).toBeNull();
  });
});
describe("execution and fallback", () => {
  it("falls back after a rate limit and records attempts and reported usage", async () => {
    const a=adapter("a","rate_limit"), b=adapter("b");
    const sink={ save:vi.fn(async () => {}) };
    const result=await executeRoute(task,context([model("a"),model("b")],[a,b]),config,{ sink });
    expect(result.record.status).toBe("success");
    expect(result.record.fallback).toBe(true);
    expect(result.record.attempts.map(x => x.failure)).toEqual(["rate_limit",null]);
    expect(result.record.usage).toEqual(usage);
    expect(result.historyStored).toBe(true);
    expect(sink.save).toHaveBeenCalledOnce();
  });
  it.each(["authentication","invalid_input"] as const)("does not retry %s", async category => {
    const a=adapter("a",category), b=adapter("b");
    const result=await executeRoute(task,context([model("a"),model("b")],[a,b]),config);
    expect(result.record.status).toBe("failed");
    expect(b.invoke).not.toHaveBeenCalled();
  });
  it("limits attempts and never falls back to unverified free access", async () => {
    const a=adapter("a","network"), b=adapter("b");
    const paid={ ...model("b"),freeTierStatus:"paid_only" as const };
    const result=await executeRoute(task,context([model("a"),paid],[a,b]),config);
    expect(result.record.attempts).toHaveLength(1);
    expect(b.invoke).not.toHaveBeenCalled();
    const limited=await executeRoute(task,context([model("a"),model("b")],[a,b]),{ ...config,maxAttempts:1 });
    expect(limited.record.attempts).toHaveLength(1);
  });
  it("times out an unresponsive adapter and selects another", async () => {
    const a: InferenceAdapter={ providerId:"a",modes:["text"],invoke:async () => new Promise(() => {}) };
    const result=await executeRoute(task,context([model("a"),model("b")],[a,adapter("b")]),config);
    expect(result.record.attempts.map(x => x.failure)).toEqual(["timeout",null]);
  });
  it("returns unavailable without an eligible model and handles cancellation", async () => {
    const ctx=context([model("a")],[]);
    expect((await executeRoute(task,ctx,config)).record.status).toBe("unavailable");
    const controller=new AbortController(); controller.abort();
    expect((await executeRoute(task,ctx,config,{ signal:controller.signal })).record.status).toBe("cancelled");
  });
  it("forwards a supported stream without fabricating usage", async () => {
    const stream=new ReadableStream({ start(c) { c.enqueue("hello"); c.close(); } });
    const a: InferenceAdapter={ providerId:"a",modes:["stream"],invoke:async () => ({
      mode:"stream",output:stream,usage:{ inputTokens:null,outputTokens:null,totalTokens:null,source:"unknown" }
    }) };
    const result=await executeRoute({ ...task,mode:"stream" },context([model("a")],[a]),config);
    expect(result.result?.output).toBe(stream);
    expect(result.record.usage.totalTokens).toBeNull();
  });
});
describe("routing persistence and API", () => {
  it("persists metadata and separates reported usage", async () => {
    const repo=new RoutingHistoryRepository(database());
    const result=await executeRoute(task,context([model("a")],[adapter("a")]),config,{
      sink:repo
    });
    expect(result.historyStored).toBe(true);
    expect((await repo.list({ status:"success" }))[0].attempts).toBe(1);
    expect(await repo.metrics()).toMatchObject({ total:1,successful:1,reportedTokens:30,estimatedTokens:null });
    expect((await repo.health(30000)).get("a")?.successes).toBe(1);
    expect((await repo.config()).freeOnly).toBe(true);
    expect(() => parseConfig({ ...config,maxAttempts:100 })).toThrow();
    expect(effectiveConfig({ ...config,freeOnly:false }).freeOnly).toBe(true);
  });
  it("previews without invoking providers and reports unavailable execution", async () => {
    const request=(op:string,body:unknown) => handleApi(new Request("https://example.test/api/v1/router/"+op,{
      method:"POST",headers:{ "Content-Type":"application/json" },body:JSON.stringify(body)
    }),["router",op],{});
    const preview=await request("preview",task);
    const data=await preview.json() as { data:{ candidates:{ eligible:boolean }[]; freeOnly:boolean } };
    expect(data.data.freeOnly).toBe(true);
    expect(data.data.candidates.every(c => !c.eligible)).toBe(true);
    expect((await request("execute",task)).status).toBe(503);
    expect((await request("preview",{ task:"" })).status).toBe(400);
  });
});
describe("additional routing boundaries", () => {
  it.each(["unavailable","service","model_unavailable"] as const)("falls back after %s", async category => {
    const a=adapter("a",category), b=adapter("b");
    const result=await executeRoute(task,context([model("a"),model("b")],[a,b]),config);
    expect(result.record.attempts.map(x => x.failure)).toEqual([category,null]);
  });
  it("respects disabled fallback and requires a larger context after safe overflow", async () => {
    const a: InferenceAdapter={ providerId:"a",modes:["text"],invoke:async () => { throw new ProviderFailure("context_overflow",true); } };
    const b=adapter("b");
    const ctx=context([model("a"),{ ...model("b"),contextWindow:16384 }],[a,b]);
    expect((await executeRoute({ ...task,allowFallback:false },ctx,config)).record.attempts).toHaveLength(1);
    expect((await executeRoute(task,ctx,config)).record.attempts.map(x => x.failure)).toEqual(["context_overflow",null]);
  });
  it("rejects oversized preview bodies", async () => {
    const r=await handleApi(new Request("https://example.test/api/v1/router/preview",{
      method:"POST",body:JSON.stringify({ task:"x".repeat(33000) })
    }),["router","preview"],{});
    expect(r.status).toBe(400);
  });
  it("labels estimated usage when an adapter supplies none", async () => {
    const a: InferenceAdapter={ providerId:"a",modes:["text"],invoke:async () => ({
      mode:"text",output:"abcd",usage:{ inputTokens:null,outputTokens:null,totalTokens:null,source:"unknown" }
    }) };
    const result=await executeRoute(task,context([model("a")],[a]),config);
    expect(result.record.usage.source).toBe("estimate");
    expect(result.record.usage.outputTokens).toBe(1);
  });
});

it("treats an invalid adapter output as a service failure", async () => {
  const a: InferenceAdapter={ providerId:"a",modes:["text"],invoke:async () => ({
    mode:"text",output:42,usage
  }) };
  const result=await executeRoute(task,context([model("a"),model("b")],[a,adapter("b")]),config);
  expect(result.record.attempts.map(x => x.failure)).toEqual(["service",null]);
});
