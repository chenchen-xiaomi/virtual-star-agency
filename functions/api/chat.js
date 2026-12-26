import { json, errorResponse, readJsonBody, requireFields, callModel, extractText } from "./_shared.js";

// POST /api/chat { model, messages } -> { text }
export async function onRequestPost({ request }) {
  try {
    const body = await readJsonBody(request);
    requireFields(body, ["model", "messages"]);
    if (!Array.isArray(body.messages) || !body.messages.length) {
      return json({ error: "messages 必须是非空数组" }, 400);
    }
    const data = await callModel(request, "/chat/completions", {
      model: body.model,
      messages: body.messages,
      temperature: 0.8,
    });
    return json({ text: extractText(data) });
  } catch (error) {
    return errorResponse(error);
  }
}
