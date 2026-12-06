import { GoogleGenAI } from "@google/genai";

// Image generation can go through Vertex AI instead of an AI Studio key.
// The AI Studio free tier has no allowance for the image model, while a
// Google Cloud project with billing can call it through Vertex.
//
// Set VERTEX_PROJECT in .env.local to switch. Vertex authenticates with
// Application Default Credentials, not a key:
//   gcloud auth application-default login
//
// These names are deliberately not GOOGLE_CLOUD_PROJECT and
// GOOGLE_GENAI_USE_VERTEXAI: the SDK reads those itself, which would move
// the text routes onto Vertex as well.

/** A client for image generation, or null when nothing is configured. */
export function googleImageClient() {
  const project = process.env.VERTEX_PROJECT?.trim();
  if (project) {
    return new GoogleGenAI({
      vertexai: true,
      project,
      location: process.env.VERTEX_LOCATION?.trim() || "us-central1",
    });
  }
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return apiKey ? new GoogleGenAI({ apiKey }) : null;
}
