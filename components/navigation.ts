import { LayoutDashboard, Command, FolderOpen, Globe, Gamepad2, AppWindow, FlaskConical, Palette, Code2, Boxes, Bot, GitFork, Settings, Workflow, Network, Users, Sparkles, Cloud, GitBranch } from "lucide-react";
export const navigation = [
  { label: "Dashboard", path: "/", icon: LayoutDashboard },
  { label: "AI Command Center", path: "/command-center", icon: Command },
  { label: "My Projects", path: "/projects", icon: FolderOpen },
  { label: "Project Builder", path: "/project-builder", icon: Code2 },
  { label: "Website Builder", path: "/website-builder", icon: Globe },
  { label: "Game Studio", path: "/game-studio", icon: Gamepad2 },
  { label: "App Builder", path: "/app-builder", icon: AppWindow },
  { label: "Research Lab", path: "/research-lab", icon: FlaskConical },
  { label: "Creative Studio", path: "/creative-studio", icon: Palette },
  { label: "Code Workspace", path: "/code-workspace", icon: Code2 },
  { label: "AI Model Center", path: "/model-center", icon: Boxes },
  { label: "AI Router", path: "/router", icon: Workflow },
  { label: "Agent Center", path: "/agent-center", icon: Bot },
  { label: "GitHub Center", path: "/github-center", icon: GitFork },
  { label: "Settings", path: "/settings", icon: Settings },
];
export const capabilities = [
  { title: "AI orchestration", description: "Coordinate models across a unified workflow.", icon: Workflow },
  { title: "Multi-model integration", description: "Connect and manage multiple AI providers.", icon: Network },
  { title: "Autonomous agents", description: "Delegate tasks to specialized agents.", icon: Users },
  { title: "Project generation", description: "Turn prompts into structured projects.", icon: Sparkles },
  { title: "Cloud preview", description: "Preview generated work in the cloud.", icon: Cloud },
  { title: "GitHub publishing", description: "Publish projects to GitHub repositories.", icon: GitBranch },
];
