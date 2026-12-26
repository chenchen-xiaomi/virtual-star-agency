import { json, errorResponse, readJsonBody, requireFields, callModel, extractText } from "./_shared.js";

// POST /api/generate { model, prompt } -> { text }
export async function onRequestPost({ request }) {
  try {
    const body = await readJsonBody(request);
    requireFields(body, ["model", "prompt"]);
    const data = await callModel(request, "/chat/completions", {
      model: body.model,
      messages: [{ role: "user", content: body.prompt }],
      temperature: 0.7,
    });
    return json({ text: extractText(data) });
  } catch (error) {
    return errorResponse(error);
  }
}
