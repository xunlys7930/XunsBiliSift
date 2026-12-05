const HOME_PATH_RE =
  /^\/(?:index\.html|(?:zh-(?:hans|hant|cn|tw|hk)|en|ja)(?:\/(?:index\.html)?)?)\/?$/i;

export function isHomePathname(
  pathname: string,
  hostname = "www.bilibili.com"
): boolean {
  if (hostname !== "www.bilibili.com") return false;
  if (pathname === "/" || pathname === "/index.html") return true;
  return HOME_PATH_RE.test(pathname);
}

export function isVideoPathname(pathname: string): boolean {
  return (
    pathname.startsWith("/video/") ||
    pathname.startsWith("/bangumi/play/") ||
    pathname.startsWith("/list/") ||
    pathname.startsWith("/festival/")
  );
}
