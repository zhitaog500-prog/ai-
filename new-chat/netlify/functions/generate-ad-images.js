const OPENAI_IMAGES_URL = "https://api.openai.com/v1/images/edits";

const sceneAngles = [
  "产品放在浅色沙滩和海浪边缘，阳光自然，留出上方标题区",
  "产品立在透明亚克力台面上，背景是远处海平线和柔和天空",
  "旅行包、墨镜、贝壳作为轻量道具，产品保持最大视觉焦点",
  "近景产品质感特写，背景虚化成海边度假氛围",
  "俯拍夏日出行物品平铺，产品在中心，四周留白干净",
  "模特手持产品但不遮挡瓶身，背景为海边步道和自然光",
  "高级杂志封面感，产品居中，低饱和蓝白配色",
  "电商主图构图，产品大、卖点区域清楚、背景保持清爽",
  "社交媒体封面构图，右侧产品，左侧保留中文标题和卖点",
  "促销活动图构图，底部预留价格和行动按钮区域"
];

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "POST,OPTIONS"
    },
    body: JSON.stringify(body)
  };
}

function dataUrlToBlob(dataUrl) {
  const match = /^data:(.+);base64,(.+)$/.exec(dataUrl || "");
  if (!match) throw new Error("图片格式不正确，请重新上传 PNG、JPG 或 WebP。");
  const bytes = Buffer.from(match[2], "base64");
  return new Blob([bytes], { type: match[1] });
}

function clampCount(count) {
  const value = Number(count);
  if (!Number.isFinite(value)) return 5;
  return Math.min(10, Math.max(5, Math.round(value)));
}

function buildPrompt(payload) {
  const count = clampCount(payload.count);
  const angles = sceneAngles.slice(0, count).map((item, index) => `${index + 1}. ${item}`).join("\n");
  const referenceText = payload.referenceImages?.length
    ? `参考上传的 ${payload.referenceImages.length} 张参考图的风格、构图、场景或色调。`
    : "没有参考图时，按文字描述自由创作。";

  return `你是一名商业广告视觉设计师。请基于上传的产品白底图，生成 ${count} 张不同构图的广告图片。

产品名：${payload.productName || "未命名产品"}
用户需求：${payload.idea}
卖点和硬性要求：${payload.sellingPoints || "按用户需求提炼 2-3 个卖点"}
风格：${payload.style || "清爽商业广告"}
参考图：${referenceText}

每张图方向：
${angles}

必须遵守：
- 产品外形、包装、颜色和比例尽量保持真实，不要改变产品结构。
- 背景要有广告氛围，但产品主体必须清晰、醒目。
- 不要直接生成可读中文小字，保留干净空间给后期排版标题、卖点和按钮。
- 画面适合社交媒体、电商或信息流广告投放。
- 不要出现夸大功效、虚假认证、绝对化承诺。`;
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return json(200, { ok: true });
  if (event.httpMethod !== "POST") return json(405, { error: "只支持 POST 请求。" });

  if (!process.env.OPENAI_API_KEY) {
    return json(500, { error: "服务还没有配置 OPENAI_API_KEY，部署后请先在环境变量里添加。" });
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch (error) {
    return json(400, { error: "请求内容不是有效 JSON。" });
  }

  if (!payload.productImage) {
    return json(400, { error: "请上传产品白底图。" });
  }

  const count = clampCount(payload.count);
  const form = new FormData();
  form.append("model", "gpt-image-1.5");
  form.append("prompt", buildPrompt({ ...payload, count }));
  form.append("n", String(count));
  form.append("size", payload.size || "1024x1536");
  form.append("image", dataUrlToBlob(payload.productImage), "product.png");

  for (const [index, dataUrl] of (payload.referenceImages || []).slice(0, 3).entries()) {
    form.append("image", dataUrlToBlob(dataUrl), `reference-${index + 1}.png`);
  }

  try {
    const response = await fetch(OPENAI_IMAGES_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: form
    });
    const result = await response.json();
    if (!response.ok) {
      return json(response.status, { error: result.error?.message || "图片生成失败。" });
    }
    return json(200, {
      images: (result.data || []).map((item) => ({
        b64_json: item.b64_json,
        url: item.url,
        revised_prompt: item.revised_prompt
      }))
    });
  } catch (error) {
    return json(500, { error: error.message || "图片生成服务暂时不可用。" });
  }
};
