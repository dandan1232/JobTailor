# JobTailor

JobTailor is a web workspace that analyzes an uploaded PDF or DOCX resume against a target job description, then returns evidence-based matching results and prioritized revision suggestions. The active app is a single Next.js full-stack project.

## Try it online

Use JobTailor at [https://job.nianan.ggff.net/](https://job.nianan.ggff.net/).

## Project studio

Open “体验 3D 讲解” on the home page to explore an example without uploading anything. For your own project, open a resume draft and select “3D 项目讲解室”. Select up to six excerpts in playback order. Each clip lasts eight seconds. Automatic suggestions use simple text rules. You can also copy an exact excerpt of up to 72 characters from one line of your draft.

- **Video** — Review all captions and numbers, then export a 720p video with optional music. Keep the tab visible during real-time recording. The browser chooses MP4 or WebM. The animations illustrate concepts and do not establish the actual architecture of your project.
- **Architecture** — Select and order nodes from your clips. Confirm that the request actually travels through these nodes before playing the animation.
- **Architecture builder** — Use “架构搭建” to arrange up to six components or excerpts along one request path. Drag nodes or tap to add them, rename and reorder them, then play the path. Check the order and remove private details before sending the chapters to “项目答辩”. Changing your excerpt selection resets the path.
- **Fault simulation** — Open “故障模拟” inside the builder to explore cache outages, slow queries, load spikes, additional servers and queue buffering. Use a compatible path or the labeled example, change the speed, scrub the timeline and download the animation. All traffic and response figures are illustrative.
- **Skills** — “技能星球” maps the current draft against its original job description. Select a planet to read the supporting text. Turn off comparison to hide job-specific gaps. Download the current group as an offline interactive HTML file or a 12-second movie. The HTML excludes resume sentences unless you explicitly include them.
- **Personal reel** — “个人宣传片” assembles selected chapters into a landscape or portrait video. Review the captions, optional public contact, introduction and results. Import a narration track or record one against the silent visual preview. The final mix can include music. Download the finished movie before leaving the tool.
- **Recorded presentation** — In “项目答辩”, choose when to switch chapters as you speak. Enable your camera and microphone on HTTPS or localhost to preview the composition. Record up to two minutes of 720p video with sound, then replay and download the MP4 or WebM locally. Keep the tab visible while recording. Download before leaving the tool.
- **Interview** — Choose “练追问” to practice a question. Camera and microphone access is optional and requires HTTPS or localhost. Recordings stay on the page for local playback. Changing questions or leaving the practice clears the recording. Local review checks the answer you type. Choosing AI feedback sends the selected excerpt, question and typed answer to the configured model provider. Audio and video are excluded.
- **Portfolio** — Preview the selected excerpts, illustrations and optional byline and bio before downloading a standalone HTML file. Review it for personal or confidential information before sharing. JobTailor does not publish it.

In the draft editor, “经历挖掘” helps you describe work you actually did. “从录屏整理经历” lets you mark up to four frames in a local video and write down your contribution and the visible outcome. The video and marked frames stay in memory. Review the text comparison before replacing the draft.

After selecting a recording, open “剪辑项目视频” to arrange clips with title cards, 3D chapters, captions, zoom, manually placed focus points and masks. Preview each frame that might contain private content. Exported clips are silent.

For follow-up practice, choose “练追问” and “开始连续追问”. Answer up to five rounds and download a local text report. Each AI turn sends the selected excerpt, current question and answer, and earlier text turns in the session to the configured model. You can use local follow-ups throughout.

## Comparing jobs and reviewing evidence

- **识别岗位截图** accepts PNG, JPEG and WebP through the picker or by pasting into the job field. Clicking the recognition button loads Tesseract and its Chinese and English language files from this site. The image stays in the browser. Correct the text before replacing or appending to the job description.
- **招聘官视角模拟** gives you ten seconds to scan the opening of the draft. Recall what stood out and check which role requirements have evidence further down. This exercise uses the current screen and cannot predict a hiring decision.
- **简历证据链** links a unique sentence to Git references, screenshots, recordings or reports for the current session. Edits that remove or duplicate the sentence require relinking. The downloadable index contains reviewed references and filenames, without the attachments. Check the index for sensitive details before sharing.

- **多岗位对比** compares the source resume with two to five descriptions in the browser. Each editable version updates the target role and moves matching evidence earlier within adjacent groups of bullets. The scores describe the original resume. Downloading sends each selected version and filename to the Word export endpoint, then bundles the documents into one ZIP in the browser.
- **简历表述自查** highlights lines that invite follow-up questions about ownership, scale or measurements. Review one change at a time in the draft comparison. The prompts use local text rules and cannot verify a claim.
- **从 GitHub 挖掘经历** queries GitHub directly for recent public commits by the specified account. Select a commit to inspect its title, link and technology hints from filenames. For private repositories, paste the output of the displayed Git command. The pasted records stay on the page. Verify authorship and remove confidential details before adding the reviewed text to your draft. Once added, the text follows the same saving, analysis and export choices as the rest of the draft.

## Project structure

```text
app/         Next.js pages and server-side API routes
components/  User interface components
lib/         Resume matching and AI integration
tests/       End-to-end tests
```

## Run locally

Start the app:

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`.

## AI configuration

The complete workflow runs in local preview mode without a model key. To enable AI analysis, copy `.env.local.example` to `.env.local` and configure a Chat Completions-compatible provider:

```text
AI_BASE_URL=https://your-provider.example/v1
AI_API_KEY=your-key
AI_MODEL=your-model
```

Resume files are parsed in memory and are not stored. When AI mode is configured, starting an analysis sends extracted resume text and the job description to the configured model provider. AI editing sends the current draft and the editing instruction. Local analysis and file export do not call the model. The page explains this before either AI action; remove personal information you do not want to send before proceeding.

Drafts keep their original resume filename and target job description when the inputs change. Regenerating an existing draft opens a comparison before replacing it, and the previous version can be restored with Undo. Supplementary reminders cannot be directly applied as resume text.

PDF export checks whether the bundled font can display every non-whitespace character. If a name or another character is unsupported, the app asks the user to download DOCX instead of silently producing a PDF with missing text.

Drafts stay in the current page by default. Users can opt in to saving the draft text, source resume text, target job description, and previous version in this browser, then use “恢复本机草稿” after a reload. AI edits stay in a separate preview until the user confirms them. New numbers and technical terms, and added/rewritten/deleted lines, are marked as review cues rather than factual verification. Incomplete or empty previews cannot replace a draft. During AI editing, the saved copy keeps the original complete draft. “清除本机草稿” removes the browser copy without clearing the editor.

Local matching recognizes a limited technical skill vocabulary, simple alternative groups, and required versus preferred skills. Missing preferred skills do not lower the score. When no supported required skills are recognized, no numeric match score is shown. This heuristic does not establish actual skill proficiency or overall suitability.

## Anonymous service limits

AI analysis, editing and interview feedback share a limit of 6 requests per browser per 10 minutes, with at most 2 concurrent requests. The server process allows 60 AI requests per hour and 4 concurrent AI requests globally. Local parsing, analysis, generation, and document export use separate quotas (60 requests per browser per 10 minutes, 3000 globally per hour, and 6 global concurrent requests). Project video and portfolio exports happen in the browser.

The server issues a signed HttpOnly browser cookie and does not trust client-supplied forwarding headers. Clearing cookies does not bypass global limits. Responses exceeding a quota return HTTP 429 with a retry time; oversized request bodies return HTTP 413. Text lengths, suggestion counts, output length and generation budgets are also bounded. Canceling or disconnecting stops model requests and releases concurrent request slots.

Limits are held in process memory, reset on restart, and protect the current single-instance deployment. Multiple replicas need a shared limiter. These request limits are not a billing cap; keep an appropriate spending limit with the model provider as well.

## Checks

```powershell
npm run lint
node --test tests/*.test.mjs
npm run build
npm run test:e2e -- ".*\.spec\.ts" --workers=2
```

## Deploy with Docker Compose

The production container listens on host port `3200` and exposes a health check
at `/api/health`.

```bash
cp .env.production.example .env.production
# Add the optional AI provider settings to .env.production.
bash scripts/deploy.sh
```

To rebuild and restart automatically after a successful `git pull` or merge,
install the repository-local post-merge hook once:

```bash
bash scripts/install-post-merge-hook.sh
```

The hook is local to the server clone and is never committed. A failed image
build leaves the currently running container untouched.
