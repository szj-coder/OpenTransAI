import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { DEFAULT_SETTINGS, PROVIDERS, canReuseRecognizedText, recognizeImage, translate, validateSettings } from '../../extension/lib/core.js';

// Run with node --test tests/live/chinese-recognition.mjs and an explicitly configured vision model.
const cases = [
  ['简体正文夹有英文', '请先更新软件，再检查 API 连接。', 'zh-Hans'],
  ['繁体正文夹有英文', '請先更新軟體，再檢查 API 連線。', 'zh-Hant'],
  ['只有一个简体特征字', '请保存文件。', 'zh-Hans'],
  ['只有一个繁体特征字', '請保存文件。', 'zh-Hant'],
  ['只有简繁共用字', '你好，明天一起吃午餐。', 'zh'],
  ['简繁各半', '请保存文件。請保存文件。', 'zh'],
  ['简体为主', '请先阅读说明，再检查网络连接。界面上有「設定」按钮。', 'zh-Hans'],
  ['繁体为主', '請先閱讀說明，再檢查網路連線。介面上有「设置」按鈕。', 'zh-Hant'],
  ['日语含相似汉字', '情報を確認してから、設定を変更してください。', 'ja'],
];

function assertSourceLanguage(actual, expected) {
  const target = { 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }[expected];
  if (target) assert.ok(canReuseRecognizedText(actual, target), `预期 ${expected}，实际 ${actual}`);
  else assert.equal(expected === 'ja' ? new Intl.Locale(actual).language : actual, expected);
}

test('真实模型区分简体、繁体和字形不明的中文', async t => {
  const {
    OPENTRANSAI_TEST_PROVIDER: provider = DEFAULT_SETTINGS.provider,
    OPENTRANSAI_TEST_BASE_URL: baseUrl = PROVIDERS[provider]?.baseUrl,
    OPENTRANSAI_TEST_MODEL: model,
    OPENTRANSAI_TEST_API_KEY: apiKey,
  } = process.env;
  assert.ok(model && apiKey, '请设置 OPENTRANSAI_TEST_MODEL 和 OPENTRANSAI_TEST_API_KEY');
  const settings = validateSettings({ ...DEFAULT_SETTINGS, provider, baseUrl, model, apiKey });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  await page.setContent('<meta charset="utf-8"><main style="display:inline-block;padding:24px;color:black;background:white;font:32px/1.5 sans-serif"></main>');
  const sample = page.locator('main');

  for (const [name, text, expected] of cases) {
    await t.test(`文本 · ${name}`, async () => {
      const result = await translate(text, settings, { targetLanguage: 'en' });
      assertSourceLanguage(result.sourceLanguage, expected);
    });
    await t.test(`OCR · ${name}`, async () => {
      await sample.evaluate((element, text) => { element.textContent = text; }, text);
      const png = await sample.screenshot();
      const image = { dataUrl: `data:image/png;base64,${png.toString('base64')}`, width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
      const result = await recognizeImage(image, settings);
      assertSourceLanguage(result.sourceLanguage, expected);
      assert.equal(result.text, text);
    });
  }
});
