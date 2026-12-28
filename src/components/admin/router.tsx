"use client";
import NextLink from "next/link";
import {
  useRouter,
  useSearchParams as useNextSearchParams,
} from "next/navigation";
import { useCallback, useMemo, type ReactNode } from "react";

const BASE = "/account";

function parsePanelAndQuery(to: string): { panel: string; query: URLSearchParams } {
  if (!to || to === "/") return { panel: "/", query: new URLSearchParams() };
  const [rawPath, rawQs = ""] = to.split("?");
  const panel = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
  return { panel, query: new URLSearchParams(rawQs) };
}

export function toAdminHref(to: string): string {
  if (!to) return BASE;
  if (/^https?:\/\//.test(to)) return to;
  const { panel, query } = parsePanelAndQuery(to);
  if (panel !== "/") query.set("panel", panel);
  const qs = query.toString();
  return qs ? `${BASE}?${qs}` : BASE;
}

export function Link({
  to,
  children,
  className,
  title,
  ...rest
}: {
  to: string;
  children?: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <NextLink href={toAdminHref(to)} className={className} title={title} {...rest}>
      {children}
    </NextLink>
  );
}

export function NavLink({
  to,
  end,
  className,
  children,
  title,
}: {
  to: string;
  end?: boolean;
  className?: string | ((state: { isActive: boolean }) => string);
  children?: ReactNode;
  title?: string;
}) {
  const searchParams = useNextSearchParams();
  const currentPanel = searchParams?.get("panel") || "/";
  const target = to.split("?")[0] || "/";
  const isActive = end
    ? currentPanel === target
    : target === "/"
      ? currentPanel === "/"
      : currentPanel === target || currentPanel.startsWith(target + "/");
  const resolved = typeof className === "function" ? className({ isActive }) : className;
  return (
    <NextLink href={toAdminHref(to)} className={resolved} title={title}>
      {children}
    </NextLink>
  );
}

export function useNavigate() {
  const router = useRouter();
  return useCallback(
    (to: string | number, opts?: { replace?: boolean }) => {
      if (typeof to === "number") {
        if (to === -1) router.back();
        return;
      }
      const href = toAdminHref(to);
      if (opts?.replace) router.replace(href);
      else router.push(href);
    },
    [router]
  );
}

export function useLocation() {
  const searchParams = useNextSearchParams();
  const pathname = searchParams?.get("panel") || "/";
  const sp = new URLSearchParams(searchParams?.toString() ?? "");
  sp.delete("panel");
  const search = sp.toString() ? `?${sp.toString()}` : "";
  return useMemo(() => ({ pathname, search, hash: "" }), [pathname, search]);
}

export function useSearchParams(): [
  URLSearchParams,
  (next: Record<string, string> | URLSearchParams, opts?: { replace?: boolean }) => void
] {
  const router = useRouter();
  const nextParams = useNextSearchParams();
  const currentPanel = nextParams?.get("panel");
  const params = useMemo(() => {
    const sp = new URLSearchParams(nextParams?.toString() ?? "");
    sp.delete("panel");
    return sp;
  }, [nextParams]);

  const setParams = useCallback(
    (next: Record<string, string> | URLSearchParams, opts?: { replace?: boolean }) => {
      const sp = next instanceof URLSearchParams ? new URLSearchParams(next.toString()) : new URLSearchParams(next);
      if (currentPanel && currentPanel !== "/") sp.set("panel", currentPanel);
      const qs = sp.toString();
      const href = qs ? `${BASE}?${qs}` : BASE;
      if (opts?.replace) router.replace(href);
      else router.push(href);
    },
    [router, currentPanel]
  );

  return [params, setParams];
}
