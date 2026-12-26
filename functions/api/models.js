import { json, errorResponse, callModel } from "./_shared.js";

// GET /api/models -> { models: [id...] }（同时用作 BYOK 测试连接）
export async function onRequestGet({ request }) {
  try {
    const data = await callModel(request, "/models");
    return json({ models: (data.data || []).map((model) => model.id) });
  } catch (error) {
    return errorResponse(error);
  }
}
