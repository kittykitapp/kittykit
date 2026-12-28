// Node bundle produced by scripts/catalog.mjs from the browser modules.
export function socialPost(url:URL): {platform:string, url:string, id:string}|undefined
export function shareDestination(raw:string): string
export function githubContents(url:URL): URL|undefined
export function linkedAsset(url:URL): URL|undefined
export function publicDomain(host:string):string
export const leaderboardURL:string
export function writeLink(key:string, source:string|undefined, activity:{channel:string,format:string,savedAs?:string}, send:(body:object)=>Promise<Response>): Promise<boolean>
export const routes: {platform:string, sources:string[]}[]
