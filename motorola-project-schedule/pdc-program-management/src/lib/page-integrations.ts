export type PageIntegration = {id:string; name:string; url:string};
export const swiftIntegration:PageIntegration = {
  id:"swift-ai", name:"Swift AI",
  url:"https://work.lenovo.com/site/sites/4c251af05250837b29cf981d20cb77158075d20e5255b6699b872545b764ce42",
};
export function usesLenovoSignIn(page:PageIntegration):boolean {
  const url=integrationUrl(page.url);
  return page.id===swiftIntegration.id && !!url && new URL(url).origin==="https://work.lenovo.com";
}
export function integrationPath(id:string) {
  return id==="swift-ai" ? "/ai-assistant" : "/connected-pages/"+encodeURIComponent(id);
}
export function integrationUrl(value:unknown, appOrigin?:string):string|null {
  if(typeof value!=="string" || value.length>2048 || !/^https:\/\//i.test(value.trim())) return null;
  try {
    const url=new URL(value.trim());
    if(url.username || url.password || url.origin===appOrigin) return null;
    return url.href;
  } catch { return null; }
}
