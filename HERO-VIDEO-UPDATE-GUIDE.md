# Homepage Hero Video — Quick Update

The homepage hero video is controlled by `assets/video/hero-video.json`.

## Fastest way to replace the video later
1. Prepare the new video as an MP4 (H.264), ideally 1600×900 (16:9), compressed for web.
2. Upload it to `assets/video/` using this exact filename: `GSS_Hero_Web_1600x900.mp4`.
3. Choose **Replace** when GitHub asks whether to overwrite the existing file.
4. The homepage will use the replacement automatically. No HTML or JavaScript edits are needed.

Keep the filename and folder exactly the same. If you want to use a different filename, change the `src` value in `assets/video/hero-video.json` to that file's path.

The current homepage video remains the fallback if the settings file cannot be loaded. Reduced-motion handling, muted autoplay, looping, and visibility-aware playback remain enabled.

Do not upload private, copyrighted, or unapproved footage. This change is source-only; it does not deploy the production website.

## Staging bandwidth guard

The redesigned staging homepage uses a static hero image. The introduction film is available in the Gallery only and must remain user-controlled with `preload="none"`. Do not add `autoplay` or change the preload setting to `metadata` / `auto`. The staging browser QA checks that opening the homepage makes zero MP4/WebM requests before a visitor chooses Play, while preserving the WebM-first and MP4-fallback sources.

The staging smoke test follows a maximum of three redirects for the two public PDF routes only. It requires the final URL to remain on the isolated staging hostname, returns HTTP 200 with an application/pdf content type, and verifies the %PDF- signature. It does not follow redirects to Production or third-party hosts.
