import { GoogleGenAI, type Content } from "@google/genai";
import { GoogleAuth } from "google-auth-library";
import { NextResponse } from "next/server";
import { requireViewer } from "@/lib/auth-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

const MODEL = process.env.VERTEX_AI_MODEL?.trim() || "gemini-2.5-flash";
const LOCATION = process.env.VERTEX_AI_LOCATION?.trim() || "global";
const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 8_000;

async function resolveProjectId() {
  const configured =
    process.env.VERTEX_AI_PROJECT?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    process.env.GCLOUD_PROJECT?.trim();
  if (configured) return configured;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      new GoogleAuth().getProjectId(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Vertex AI project discovery timed out")), 4_000);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function createClient() {
  const project = await resolveProjectId();
  if (!project) throw new Error("Vertex AI project is not configured");
  return new GoogleGenAI({
    vertexai: true,
    project,
    location: LOCATION,
    apiVersion: "v1",
  });
}

function normalizeMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(-MAX_MESSAGES)
    .filter((item): item is ChatMessage => {
      if (!item || typeof item !== "object") return false;
      const candidate = item as Partial<ChatMessage>;
      return (
        (candidate.role === "user" || candidate.role === "assistant") &&
        typeof candidate.content === "string" &&
        candidate.content.trim().length > 0 &&
        candidate.content.length <= MAX_MESSAGE_LENGTH
      );
    })
    .map((item) => ({ ...item, content: item.content.trim() }));
}

export async function GET() {
  const access = await requireViewer("ai-assistant");
  if (!access.ok) return access.response;

  try {
    await resolveProjectId();
    return NextResponse.json({ configured: true, model: MODEL });
  } catch {
    return NextResponse.json({ configured: false, model: MODEL });
  }
}

export async function POST(request: Request) {
  const access = await requireViewer("ai-assistant");
  if (!access.ok) return access.response;

  let payload: { messages?: unknown };
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const messages = normalizeMessages(payload.messages);
  if (messages.length === 0 || messages.at(-1)?.role !== "user") {
    return NextResponse.json({ error: "A user message is required" }, { status: 400 });
  }

  const contents: Content[] = messages.map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: message.content }],
  }));

  try {
    const client = await createClient();
    const response = await client.models.generateContent({
      model: MODEL,
      contents,
      config: {
        systemInstruction:
          "You are PDC Assistant, a concise program-management copilot. Help with schedules, risks, roadmaps, status updates, and decision summaries. Never claim access to project data that is not present in the conversation. State uncertainty clearly and ask for the missing project context when needed.",
        temperature: 0.25,
        maxOutputTokens: 1_200,
      },
    });
    const text = response.text?.trim();
    if (!text) throw new Error("Vertex AI returned an empty response");
    return NextResponse.json({ message: text, model: MODEL });
  } catch {
    return NextResponse.json(
      { error: "AI service connection failed. Check the Cloud Run service account and Vertex AI configuration." },
      { status: 502 },
    );
  }
}
