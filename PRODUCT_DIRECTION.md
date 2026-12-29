# Product direction

## Platform split

The current direction is to market **Music Transfer** as the website product. The other three projects should be Mac or iPhone apps. Their exact names and the Music Transfer source/destination services still need to be added before writing detailed feature copy.

| Project or workflow currently visible | Platform direction | Readiness and fit |
|---|---|---|
| Music Transfer | Website | Best web candidate, as directed. Keep the first site focused on what it transfers, supported sources/destinations, and a clear transfer flow. Those specifics are not in this repository yet. |
| AI Photo Enhanced | Mac app first; iPhone only with a cloud-processing path | The repository has a ComfyUI starter, not a working photo editor. Its JSON is text-to-image: it has an empty latent and no source-photo input. The documented photo-to-photo graph still needs to be built and connected to inference. |
| Flux face LoRA training | Defer as a separate feature | Training needs a curated set of face images, cloud GPU time, and a compatible model export. That adds privacy, support, and cost work before the editor itself is proven. A Mac app could later guide setup and manage results; the actual training would still run on a hosted GPU. |
| Video character/face workflows | Mac/iPhone app client later; not the first marketing website | The ComfyUI examples use cloud inference and several model steps. They can technically be exposed through an API, but they bring larger uploads, longer jobs, provider costs, and more privacy decisions. A native app can present a simpler interface while sending jobs to a cloud workflow. |
| Sora/Veo image-to-video comparisons | Keep separate from the photo product | These make new video from a prompt or reference image; they are not photo enhancement or a direct replacement for a person in an existing clip. |

The names of the three non-web projects are not all present as separate product folders here. The table classifies the photo, LoRA, and video work that is documented in this repository; replace or rename rows to match the actual product list.

## Why the photo work is not the first website product

The existing graph at `ComfyUI-Face-Workflow/Flux_Face_LoRA_Mac_Test.json` is a model/LoRA generation test, not an image editor. It starts from an empty latent and has no `Load Image` input. A real hosted photo product would need a working img2img or inpaint graph, authenticated uploads, private result storage, job status handling, deletion controls, cost limits, and provider configuration.

Comfy's API can run workflows from an app, but Comfy's current docs say cloud API access requires a paid plan. Comfy API deployments also bill GPU and model storage, and Comfy documents 24-hour retention for inputs and outputs sent through that API. These are workable for a later cloud-backed app, but they need to be priced and explained before launch. See the [Comfy API quickstart](https://docs.comfy.org/development/api-development/quickstart) and [Comfy API deployment FAQ](https://support.comfy.org/articles/2703236295-comfy-api-deploy-your-comfyui-workflow-as-an-api).

## Music Transfer marketing site

Start with a simple public landing page for Music Transfer. Do not advertise platforms, DRM support, transfer guarantees, speed, security certifications, or a free tier until those capabilities are confirmed. The first version should communicate the product idea, show a short three-step flow, answer the most likely compatibility questions, and lead visitors to a demo or waitlist once one exists.

The currently visible `web` folder is an AI Photo Enhanced app scaffold. It is not the Music Transfer site and its account, database, and payment code is not connected to a live service. Keep it as a separate prototype until the Music Transfer project details are supplied.
