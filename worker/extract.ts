import { mediaUrl, type Post } from '../src/links'

type Result = { media: string } | { reason: string; message: string }
const unavailable = (message: string): Result => ({ reason: 'no_file', message })
const restricted = (message: string): Result => ({ reason: 'restricted', message })

// Read JSON data only. Never evaluate a platform's scripts.
export function extract(post: Post, html: string): Result {
  const { platform, id } = post
  if (platform === 'Instagram') {
    const encoded = html.match(/"contextJSON"\s*:\s*("(?:[^"\\]|\\.)*")/)?.[1]
    if (encoded) {
      const info = JSON.parse(JSON.parse(encoded))
      const clip = info.gql_data?.shortcode_media
      if (info.context?.copyright_blocked || clip?.owner?.is_private || clip?.is_video === false) {
        return restricted('Instagram did not make this video available in its public embed.')
      }
      if (clip?.shortcode === id) {
        const media = mediaUrl(platform, clip.video_url)
        if (media) return { media }
      }
    }
    return unavailable('Instagram returned a page without a public video file. Try a different public Reel.')
  }

  if (platform === 'TikTok') {
    const script = html.match(/<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/)?.[1]
    if (script) {
      const detail = JSON.parse(script).__DEFAULT_SCOPE__?.['webapp.video-detail']
      const item = detail?.itemInfo?.itemStruct
      if (detail?.statusCode || item?.privateItem || item?.secret || item?.author?.privateAccount) {
        return restricted('TikTok marked this post as unavailable.')
      }
      if (item?.id === id) {
        const media = mediaUrl(platform, item.video?.downloadAddr)
        if (media && !item.author?.downloadSetting) return { media }
        return unavailable('TikTok did not offer a download for this video. Check whether Save video is available in TikTok.')
      }
    }
    return unavailable('TikTok did not return public post details. Try the full post link.')
  }

  const match = /(?:var\s+)?ytInitialPlayerResponse\s*=\s*/.exec(html)
  if (match) {
    const start = match.index + match[0].length
    const end = html.indexOf(';</script>', start)
    if (end > start) {
      const player = JSON.parse(html.slice(start, end))
      if (player.playabilityStatus?.status !== 'OK' || player.videoDetails?.isLiveContent) {
        return restricted('YouTube did not offer this as a public, playable recording.')
      }
      if (player.videoDetails?.videoId === id) {
        // Only use complete, directly linked files. Do not attempt to unlock
        // signature-protected streams or treat an adaptive track as a movie.
        for (const format of player.streamingData?.formats ?? []) {
          const media = mediaUrl(platform, format.url)
          if (media && format.mimeType?.startsWith('video/mp4') && format.audioQuality) return { media }
        }
        if (player.streamingData?.adaptiveFormats?.length) {
          return unavailable('YouTube listed separate streaming tracks without a direct MP4.')
        }
      }
    }
  }
  return unavailable('YouTube returned no direct video file. Try a different public video.')
}
