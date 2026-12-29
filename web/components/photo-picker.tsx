"use client";

import { useEffect, useState } from "react";

export function PhotoPicker() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function select(candidate?: File) {
    setError("");
    if (!candidate) return;
    if (!candidate.type.match(/^image\/(jpeg|png|webp)$/)) { setFile(null); setError("Choose a JPG, PNG, or WEBP image."); return; }
    if (candidate.size > 20 * 1024 * 1024) { setFile(null); setError("The image must be smaller than 20 MB."); return; }
    setFile(candidate);
  }

  return <>
    <label className={`drop-zone${file ? " has-photo" : ""}`} htmlFor="photo-file" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); select(event.dataTransfer.files[0]); }}>
      {preview ? <img className="photo-preview" src={preview} alt="Local preview of the selected photo" /> : <><span className="upload-symbol">↑</span><strong>Drop your photo here</strong><span className="browse-copy">or browse your device</span></>}
      <span className="button button-dark button-small">{file ? "Choose a different photo" : "Choose a photo"}</span>
      <input id="photo-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => select(event.target.files?.[0])} />
      <small>{file ? `${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB · preview stays in this browser` : "JPG, PNG, or WEBP · Up to 20 MB"}</small>
    </label>
    {error && <p className="form-error picker-error">{error}</p>}
  </>;
}
