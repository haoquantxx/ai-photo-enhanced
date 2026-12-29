# Introduction

Build a hybrid **Mac + Cloud** face-enhancement product:
- On your **Apple M3 Max**, **FaceEnhanced.app** takes your 10–15 good reference photos, measures every photo's 3D head orientation (`yaw`, `pitch`, `roll`) locally with Apple Vision, and scrubs/encodes video frames with `AVFoundation`.
- In the **Cloud**, it sends your target bad photo (or video frame) plus the closest angle-matched good photos to **Google Gemini (Nano Banana 2.1 / Pro)**, **OpenAI (GPT Image 2)**, or **ByteDance (Seedream)** — instructing the model to fit your real face naturally without altering the background, expression, angle, or lighting.
- On the **Web (`comfy-photo-app/`)**, visitors download `FaceEnhanced-macOS.zip`, create Supabase accounts, subscribe via Stripe, submit ComfyUI studio jobs, report bugs, and chat with the AI support widget.

---

**Next:** [Project setup →](02-project-setup.md)
