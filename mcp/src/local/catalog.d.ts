// Node bundle produced by scripts/catalog.mjs from the browser modules.
export function socialPost(url:URL): {platform:string, url:string, id:string}|undefined
export function shareDestination(raw:string): string
export function githubContents(url:URL): URL|undefined
export function linkedAsset(url:URL): URL|undefined
export function publicDomain(host:string):string
export const leaderboardURL:string
export function sendCounter(event:{kind:'link',domain:string,source:string,channel:string,format:string,savedAs:string},send:typeof fetch):Promise<boolean>
export const channels:string[]
export const activityFormats:string[]
export function activityKey(action:'links'|'downloads'|'shares',channel:string,format:string):string
export function bucketKeys(time:number):{hour:string,day:string}
export const routes: {platform:string, sources:string[]}[]
