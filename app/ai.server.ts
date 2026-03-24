// app/services/ai.server.ts
import { GoogleGenerativeAI } from "@google/generative-ai";
import dotenv from "dotenv";

dotenv.config();

if (!process.env.VITE_GOOGLE_AI_API_KEY) {
  throw new Error("VITE_GOOGLE_AI_API_KEY is missing from .env file");
}

const genAI = new GoogleGenerativeAI(process.env.VITE_GOOGLE_AI_API_KEY);
const API_KEY = process.env.VITE_GOOGLE_AI_API_KEY;

// ─── Brand DNA Types ──────────────────────────────────────────────────────────

export interface BrandDNA {
  brandName: string;
  tagline: string;
  mission: string;
  personality: string[];
  colorPalette: {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
    text: string;
    hex: string[];
  };
  typography: {
    style: string;
    mood: string;
  };
  targetAudience: string;
  productCategory: string;
  visualStyle: string;
  cinematicStyle: string;
  keywords: string[];
}

export interface VideoGenerationResult {
  videoUrl?: string;
  operationName?: string;
  status: "pending" | "completed" | "failed";
  error?: string;
  _rawDone?: any; // full poll response when done=true, for debugging
}

// ─── Brand DNA Analysis ───────────────────────────────────────────────────────

export const aiService = {
  async analyzeBrandFromUrl(htmlSnippet: string, storeDomain: string): Promise<BrandDNA> {
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash-lite",
      generationConfig: { responseMimeType: "application/json" },
    });

    const prompt = `
You are a world-class brand strategist and creative director. Deeply analyze the following HTML content from the e-commerce store at domain "${storeDomain}" and extract a complete brand DNA profile.

HTML Content:
${htmlSnippet}

Extract and infer:
1. Brand name, tagline, mission/values
2. Color palette (extract hex codes from inline styles, CSS variables, or infer from brand cues)
3. Brand personality (adjectives: e.g. "luxurious", "playful", "minimalist", "bold")
4. Typography mood and style
5. Target audience
6. Product category
7. Visual style (e.g. "clean editorial", "dark luxury", "vibrant streetwear")
8. Cinematic style for video (e.g. "slow-motion macro with soft bokeh", "fast-cut urban energy", "golden hour lifestyle")
9. Brand keywords

Return a JSON object matching EXACTLY this TypeScript interface:
{
  "brandName": string,
  "tagline": string,
  "mission": string,
  "personality": string[],
  "colorPalette": {
    "primary": string (hex),
    "secondary": string (hex),
    "accent": string (hex),
    "background": string (hex),
    "text": string (hex),
    "hex": string[] (array of all detected hex colors)
  },
  "typography": { "style": string, "mood": string },
  "targetAudience": string,
  "productCategory": string,
  "visualStyle": string,
  "cinematicStyle": string,
  "keywords": string[]
}

If you cannot extract a value, make a smart educated guess based on context. ALWAYS return valid hex colors. Never return null or undefined.
    `.trim();

    try {
      const result = await model.generateContent(prompt);
      const text = result.response.text();
      return JSON.parse(text) as BrandDNA;
    } catch (error: any) {
      console.error("Brand DNA analysis error:", error);
      throw new Error(`Brand analysis failed: ${error.message}`);
    }
  },

  // ─── Generate video prompt from product + brand DNA ───────────────────────

  async buildVideoPrompt(
    productTitle: string,
    productDescription: string,
    imageUrl: string,
  ): Promise<string> {
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash-lite" });

    const prompt = `
You are a world-class product video director. Your job is to write a single Veo 3 video generation prompt that makes the PRODUCT the undisputed hero of every frame.

PRODUCT (this is what the video must show): "${productTitle}"
PRODUCT DESCRIPTION: "${productDescription}"

STRICT RULES — every rule must be followed:
1. The product ("${productTitle}") MUST appear in frame for the ENTIRE video. It is never implied, never off-screen.
2. Start with a TIGHT close-up or macro shot of the product showing its texture, material, or defining detail.
3. The camera must slowly orbit, glide past, or pull back to reveal the full product — never a static shot.
4. If the product is wearable or usable, show it being worn or used by hands/body in a lifestyle moment — but the product stays dominant in frame.
5. Lighting must dramatically flatter the product: rim light, studio fill, or golden-hour glow hitting its surface directly.
6. NO generic lifestyle scenes without the product. NO empty environments. The product is always the subject, never the context.
7. End on a beauty shot: product centered, perfectly lit, slight rotation or breathing zoom.

PROMPT FORMAT — write it as one continuous cinematic shot description (4-6 sentences). Be extremely specific about:
- Exact camera movement (e.g. "slow 180° orbit", "macro pull-focus", "low-angle dolly push")
- How light hits the product surface specifically
- What the product is doing or how it's being featured
- The mood and color grading

Return ONLY the final prompt text. No explanations, no labels, no bullet points.
    `.trim();

    const result = await model.generateContent(prompt);
    return result.response.text().trim();
  },

  // ─── Veo Video Generation ─────────────────────────────────────────────────
  //
  // Endpoint : POST /v1beta/models/veo-3.0-generate-001:predictLongRunning
  // Poll     : GET  /v1beta/{operationName}
  //
  // Supported parameters: aspectRatio, sampleCount, durationSeconds, personGeneration
  // NOT supported: enhancePrompt, resolution, videoConfig, responseModalities

  async generateProductVideo(
    productTitle: string,
    productDescription: string,
    imageUrl: string,
    customPrompt?: string | null
  ): Promise<VideoGenerationResult> {
    try {
      // Use custom prompt if provided, otherwise build one from product info
      const videoPrompt = customPrompt?.trim()
        ? customPrompt.trim()
        : await aiService.buildVideoPrompt(productTitle, productDescription, imageUrl);

      console.log("📝 Using", customPrompt?.trim() ? "custom" : "AI-generated", "prompt:", videoPrompt);

      // Optionally attach the product image (image-to-video mode)
      let imageInstance: Record<string, any> = {};
      try {
        const b64 = await fetchImageAsBase64(imageUrl);
        const mime = imageUrl.match(/\.png(\?|$)/i) ? "image/png" : "image/jpeg";
        imageInstance = { image: { bytesBase64Encoded: b64, mimeType: mime } };
        console.log("🖼️  Image attached for image-to-video");
      } catch (imgErr: any) {
        console.warn("⚠️  Image fetch failed, falling back to text-to-video:", imgErr.message);
      }

      // Prefix the prompt with a hard anchor so Veo treats the image as the subject
      const anchoredPrompt = [
        `SUBJECT: The exact product shown in the reference image — "${productTitle}".`,
        `The product must be visible and prominently featured throughout the entire video.`,
        videoPrompt,
      ].join(" ");

      console.log("📤 Final Veo prompt:\n", anchoredPrompt);

      const VEO_MODEL = "veo-3.0-fast-generate-001";
      const reqBody = {
        instances: [{ prompt: anchoredPrompt, ...imageInstance }],
        parameters: {
          aspectRatio: "16:9",
          sampleCount: 1,
          durationSeconds: 4,

        },
      };

      console.log("📤 Veo request body (prompt truncated):", JSON.stringify({
        ...reqBody,
        instances: reqBody.instances.map((i: any) => ({
          ...i,
          image: i.image ? { mimeType: i.image.mimeType, bytesBase64Encoded: "[base64 truncated]" } : undefined,
        })),
      }, null, 2));

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${VEO_MODEL}:predictLongRunning?key=${process.env.VITE_GOOGLE_AI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(reqBody),
        }
      );

      const responseText = await response.text();
      console.log(`📥 Veo predictLongRunning HTTP ${response.status}:`, responseText);

      if (!response.ok) {
        throw new Error(`Veo API error ${response.status}: ${responseText}`);
      }

      const data = JSON.parse(responseText);

      if (data.name) {
        console.log("✅ Operation started:", data.name);
        return { operationName: data.name, status: "pending" };
      }

      return { status: "failed", error: "No operation name in Veo response" };
    } catch (error: any) {
      console.error("generateProductVideo error:", error);
      return { status: "failed", error: error.message };
    }
  },

  // ─── Poll long-running operation ──────────────────────────────────────────

  async pollVideoOperation(operationName: string): Promise<VideoGenerationResult> {
    try {
      const opPath = operationName.replace(/^\//, "");
      const url = `https://generativelanguage.googleapis.com/v1beta/${opPath}?key=${process.env.VITE_GOOGLE_AI_API_KEY}`;

      console.log("🔄 Polling:", url);

      const response = await fetch(url, { method: "GET" });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Poll HTTP ${response.status}: ${errText}`);
      }

      const data = await response.json();

      // ── Always log the full response so we can see the real shape ──────────
      console.log("📥 Poll response:", JSON.stringify(data, null, 2));

      if (!data.done) {
        console.log("⏳ Still in progress…");
        return { status: "pending", operationName };
      }

      // Operation marked done — check top-level error first
      if (data.error) {
        console.error("❌ Operation error:", data.error);
        return {
          status: "failed",
          error: `Veo error ${data.error.code}: ${data.error.message}`,
          _rawDone: data,
        };
      }

      console.log("✅ Operation done. Scanning for video URI…");

      // ── Actual response shape (confirmed from live API) ─────────────────────
      // {
      //   response: {
      //     "@type": "...PredictLongRunningResponse",
      //     generateVideoResponse: {
      //       generatedSamples: [{ video: { uri: "https://..." } }]
      //     }
      //   }
      // }
      const videoUri: string | undefined =
        data.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri;

      if (videoUri) {
        console.log("🎉 Video URI found:", videoUri);
        const downloadUrl = videoUri.includes("?")
          ? `${videoUri}&key=${process.env.VITE_GOOGLE_AI_API_KEY}`
          : `${videoUri}?key=${process.env.VITE_GOOGLE_AI_API_KEY}`;
        return { videoUrl: downloadUrl, status: "completed" };
      }

      // ── Nothing matched — return full raw response for diagnosis ───────────
      console.error("❌ Video URI not found in response. Full data:", JSON.stringify(data, null, 2));
      return {
        status: "failed",
        error: `Video URI not found. Raw response → ${JSON.stringify(data)}`,
        _rawDone: data,
      };
    } catch (error: any) {
      console.error("pollVideoOperation error:", error);
      return { status: "failed", error: error.message };
    }
  },

// ─── Add generated video to Shopify product media ────────────────────────────
  //
  // Flow:
  //   1. Download video from Veo URI (has API key already appended)
  //   2. Request a Shopify staged upload target (gets an S3 pre-signed URL)
  //   3. PUT the video bytes to S3
  //   4. Call productCreateMedia with the S3 resource URL → adds to gallery
  //
  // All Shopify GraphQL calls go through the admin client passed in from the action.

  async addVideoToProductGallery(
    adminGraphql: (query: string, options?: any) => Promise<any>,
    productId: string,        // Shopify GID, e.g. "gid://shopify/Product/123"
    videoUrl: string,         // The Veo download URL (with API key)
    productTitle: string
  ): Promise<{ success: boolean; mediaId?: string; error?: string }> {
    try {
      // ── Step 1: Download video from Veo ─────────────────────────────────────
      console.log("⬇️  Downloading video from Veo…");
      const videoRes = await fetch(videoUrl);
      if (!videoRes.ok) throw new Error(`Video download failed: ${videoRes.status}`);
      const videoBuffer = await videoRes.arrayBuffer();
      const videoBytes = Buffer.from(videoBuffer);
      const fileSizeBytes = videoBytes.byteLength;
      console.log(`✅ Downloaded ${(fileSizeBytes / 1024 / 1024).toFixed(2)} MB`);

      // ── Step 2: Request staged upload target from Shopify ───────────────────
      console.log("📤 Requesting Shopify staged upload…");
      const stagedRes = await adminGraphql(`
        mutation stagedUploadsCreate($input: [StagedUploadInput!]!) {
          stagedUploadsCreate(input: $input) {
            stagedTargets {
              url
              resourceUrl
              parameters {
                name
                value
              }
            }
            userErrors { field message }
          }
        }
      `, {
        variables: {
          input: [{
            resource: "VIDEO",
            filename: `${productTitle.replace(/[^a-z0-9]/gi, "-").toLowerCase()}-veo.mp4`,
            mimeType: "video/mp4",
            fileSize: String(fileSizeBytes),
            httpMethod: "POST",
          }],
        },
      });

      const stagedJson = await stagedRes.json();
      const stagedTarget = stagedJson.data?.stagedUploadsCreate?.stagedTargets?.[0];
      const stagedErrors = stagedJson.data?.stagedUploadsCreate?.userErrors ?? [];

      if (stagedErrors.length > 0) {
        throw new Error(`Staged upload error: ${stagedErrors.map((e: any) => e.message).join(", ")}`);
      }
      if (!stagedTarget) {
        throw new Error("No staged upload target returned from Shopify");
      }

      console.log("✅ Staged upload target:", stagedTarget.url);

      // ── Step 3: POST video to Shopify's S3 pre-signed URL ───────────────────
      console.log("☁️  Uploading video to Shopify storage…");
      const formData = new FormData();

      // Add all required S3 parameters first (order matters for S3)
      for (const param of stagedTarget.parameters) {
        formData.append(param.name, param.value);
      }

      // File must be appended last
      const blob = new Blob([videoBytes], { type: "video/mp4" });
      formData.append("file", blob, "product-video.mp4");

      const uploadRes = await fetch(stagedTarget.url, {
        method: "POST",
        body: formData,
      });

      if (!uploadRes.ok) {
        const uploadErr = await uploadRes.text();
        throw new Error(`S3 upload failed (${uploadRes.status}): ${uploadErr}`);
      }

      console.log("✅ Video uploaded to Shopify storage");

      // ── Step 4: Attach to product media gallery ──────────────────────────────
      console.log("🎬 Attaching video to product gallery…");
      const mediaRes = await adminGraphql(`
        mutation productCreateMedia($media: [CreateMediaInput!]!, $productId: ID!) {
          productCreateMedia(media: $media, productId: $productId) {
            media {
              ... on Video {
                id
                status
                sources {
                  url
                  mimeType
                }
              }
            }
            mediaUserErrors { field message }
            product { id title }
          }
        }
      `, {
        variables: {
          productId,
          media: [{
            originalSource: stagedTarget.resourceUrl,
            alt: `${productTitle} — AI generated product video`,
            mediaContentType: "VIDEO",
          }],
        },
      });

      const mediaJson = await mediaRes.json();
      const mediaErrors = mediaJson.data?.productCreateMedia?.mediaUserErrors ?? [];

      if (mediaErrors.length > 0) {
        throw new Error(`Media attach error: ${mediaErrors.map((e: any) => e.message).join(", ")}`);
      }

      const mediaId = mediaJson.data?.productCreateMedia?.media?.[0]?.id;
      console.log("✅ Video added to product gallery. Media ID:", mediaId);

      return { success: true, mediaId };
    } catch (error: any) {
      console.error("addVideoToProductGallery error:", error);
      return { success: false, error: error.message };
    }
  },
};

// ─── Helper: fetch image → base64 ─────────────────────────────────────────────

async function fetchImageAsBase64(imageUrl: string): Promise<string> {
  const response = await fetch(imageUrl);
  if (!response.ok) throw new Error(`Image fetch failed: ${response.status}`);
  const buffer = await response.arrayBuffer();
  return Buffer.from(buffer).toString("base64");
}