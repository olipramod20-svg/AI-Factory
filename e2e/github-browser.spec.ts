import { expect, test } from "@playwright/test";
test("GitHub Center displays actual API responses for public repository data",async({page})=>{
  await page.route("https://api.github.com/repos/demo/sample**",async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==="/repos/demo/sample")return route.fulfill({json:{full_name:"demo/sample",html_url:"https://github.com/demo/sample",description:"Example repository",private:false,default_branch:"main",updated_at:"2026-12-01",language:"TypeScript",stargazers_count:12,forks_count:2,open_issues_count:1}});
    if(url.pathname.endsWith("/branches"))return route.fulfill({json:[{name:"main",protected:false,commit:{sha:"abcdef1234567890"}}]});
    if(url.pathname.endsWith("/commits"))return route.fulfill({json:[{sha:"abcdef1234567890",html_url:"https://github.com/demo/sample/commit/abcdef1234567890",commit:{message:"Add workspace",author:{name:"Example",date:"2026-12-01"}},author:{login:"demo"}}]});
    if(url.pathname.endsWith("/actions/runs"))return route.fulfill({json:{workflow_runs:[{id:7,name:"CI",status:"completed",conclusion:"success",html_url:"https://github.com/demo/sample/actions/runs/7",created_at:"2026-12-01",head_branch:"main"}]}});
    return route.fulfill({status:404,json:{message:"Not found"}});
  });
  await page.goto("/github-center");
  await page.getByLabel("Owner").fill("demo");
  await page.getByLabel("Repository").fill("sample");
  await page.getByRole("button",{name:"Load public repository"}).click();
  await expect(page.getByRole("heading",{name:"demo/sample"})).toBeVisible();
  await expect(page.getByText("Add workspace")).toBeVisible();
  await expect(page.getByText("CI · completed · success")).toBeVisible();
  await expect(page.getByText("does not connect an account", {exact:false})).toBeVisible();
});
