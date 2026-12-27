# KittyKit and copyright

**Launch recommendation** — Keep the unrestricted social downloader in private testing with authorized material. For a public launch, offer conversion where both the source and the rights holder permit it. For everything else, open the original post or the publisher’s official download option. This is a product risk assessment for multiple possible markets. A lawyer in the intended launch countries should review the actual workflow and provider agreements.

## What the product does

A plain link sends someone to the publisher to watch a video. In KittyKit, the person supplies the link. KittyKit sends it to multiple extractors, selects a file offer and fetches the media in the browser. Some services prepare a file on their servers. The browser can combine tracks, generate an MP3 and save a separate copy. It can fetch the video before the person presses Download. [Source selection and transfers](../src/sources/video-sources.ts) · [Preview and save flow](../src/sources/providers.ts)

That distinction matters even if KittyKit only hosts static files, takes no money and stores no media. A user may have permission to watch a post without having permission to make a copy. A creator may own the footage but have a license for music that covers only in-platform use. A composition and a recording can have different owners. [US Copyright Office guide to music rights](https://www.copyright.gov/music-modernization/sound-recordings-vs-musical-works.pdf)

## What courts and statutes say

| Market | Why it matters |
| --- | --- |
| Canada | An online service primarily intended to enable infringement can itself infringe when someone actually infringes through it. Courts may weigh promotion, knowledge, significant lawful uses, steps to limit infringement, financial benefits and whether the business would work without infringement. [Copyright Act §27(2.3)–(2.4)](https://laws-lois.justice.gc.ca/eng/acts/C-42/section-27.html) |
| United States | Copying generally needs authorization or an exception. In *Cox v. Sony*, the Supreme Court explained that contributory liability requires intent, which can be shown through affirmative inducement or a service tailored to infringement. The case involved an internet provider. A general conversion tool with substantial lawful uses and an app marketed to copy restricted streams present different facts. Other liability theories can apply. [Copyright Act §§106–107](https://www.copyright.gov/title17/92chap1.html#106) · [Supreme Court opinion](https://www.supremecourt.gov/opinions/25pdf/24-171_bq7d.pdf) |
| European Union | A normal link to a freely available authorized publication is generally lower risk. Knowledge of unauthorized publication, financial motive and deliberate intervention can change the analysis. In *Filmspeler*, the court addressed a player deliberately configured to facilitate access to unauthorized streams. Private-copy exceptions cannot cover unlawful sources. The cases address different facts from KittyKit. [Svensson](https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX%3A62012CJ0466_SUM) · [GS Media](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:62015CJ0160) · [Filmspeler](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:62015CJ0527) · [ACI Adam](https://curia.europa.eu/site/upload/docs/application/pdf/2014-04/cp140058en.pdf) |
| India | Personal fair dealing and limited transient storage for links have conditions. They do not automatically cover a service enabling permanent exports. In *Saregama India v. EN.SSYOU.TUBE*, the Delhi High Court issued an interim injunction involving specific stream-ripping sites and the claimant’s works. In March 2026 it extended the order to 39 more defendants and directed domain suspensions. This case does not decide the legality of every converter. [Copyright Act §52](https://www.indiacode.nic.in/bitstream/123456789/1367/1/a195714.pdf#page=35) · [November order, para. 29](https://delhihighcourt.nic.in/app/showlogo/1763209073_7066af8ca7752a8b_687_11912025.pdf/2025#page=15) · [March order, paras. 5–12](https://www.dot.gov.in/static/uploads/2026/03/89cac725dee762d8ffc39cab46081dd6.pdf#page=11) |

In the US, the linking safe harbor in §512(d) is conditional and specific to qualifying activities. Among other things, knowledge, takedown handling, repeat-infringer policies and control over financially beneficial infringement matter. A complaint form or “use at your own risk” notice alone cannot establish eligibility. Separately, providing tools or services to circumvent qualifying technological protections can carry its own risk. A browser allowing a network request supplies no copyright license. [17 USC §512(d), (i)](https://www.copyright.gov/title17/92chap5.html#512) · [17 USC §1201](https://www.copyright.gov/title17/92chap12.html#1201)

## Platform rules apply separately

- [YouTube’s US terms](https://www.youtube.com/static?template=terms&hl=en&gl=US) restrict downloads and automated access, with specific exceptions. The uploader's approval alone may not authorize a third-party extractor.
- [Instagram’s terms](https://srt.facebook.com/help/instagram/581066165581870/) restrict automated access or collection without express permission. [LinkedIn’s agreement](https://www.linkedin.com/legal/user-agreement) also restricts copying, scraping and unauthorized automation.
- [TikTok’s download guidance](https://support.tiktok.com/en/using-tiktok/exploring-videos/video-downloads?lang=en) says creators control whether a save option is available. A creator enabling the official button does not necessarily authorize automated extraction or a separate audio export.
- Check each community operator’s terms and its permission to provide the service. Keyless access and successful test downloads establish technical availability only.

## Lower-risk design for the existing link field

1. Check the source and the user's rights before any automated extraction or prefetch. Accept authorized direct links and participating publishers with documented permission for the intended actions. Keep storage credentials and restricted URLs out of third-party lookups.
2. Offer MP4 only if copying is allowed. Enable MP3 only when separate audio export is also allowed. Keep any required attribution and license information.
3. When permission is unclear, give the user an **Open original** action. Do not retry through another extractor to override disabled downloads, sign-in requirements, paywalls or technical protections.
4. Publish a rights-contact address, respond to substantiated complaints, disable reported routes when appropriate and prevent repeat misuse. Have counsel review relevant exceptions, operator obligations and each launch market before public release.

These steps are recommendations. The current prototype does not verify copyright ownership or enforce a licensing policy.
