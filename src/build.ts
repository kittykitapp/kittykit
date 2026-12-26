// Default commands use the link-only video edition. Keep the legacy file
// tools and the developer evaluation routes separate from that build.
const mode=import.meta.env.MODE
export const verificationBuild=mode==='provider-review'
export const videoEdition=mode==='videos' || mode==='videos-standalone'
export const adFreeEdition=verificationBuild || videoEdition || mode==='providers' || mode==='providers-standalone'
export const singleFile=mode==='standalone' || mode==='providers-standalone' || mode==='videos-standalone'
