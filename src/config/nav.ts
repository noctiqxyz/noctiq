import { BRAND } from "@/config/brand";

export const NAV = [
  { href: "/run", label: "Run a task" },
  { href: "/tasks", label: "Bills" },
  { href: "/sdk", label: "SDK" },
  { href: "/method", label: "Rules" },
  { href: "/token", label: BRAND.symbol },
] as const;

/** Every public route, for the sitemap (task pages are listed from the chain at request time). */
export const ROUTES = ["/", "/run", "/tasks", "/sdk", "/method", "/token"] as const;
