import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRequest, DEFAULT_SETTINGS, PROVIDERS } from '../extension/lib/core.js';

const { identifierWords, toCamelCase } = globalThis.OpenTransAIIdentifiers;
const settings = { ...DEFAULT_SETTINGS, apiKey: 'fixture-only' };

test('单个驼峰名称按单词拆分，保留缩写和数字', () => {
  for (const [name, words] of [
    ['getUserName', 'get User Name'], ['UserProfile', 'User Profile'],
    ['HTTPServerURL', 'HTTP Server URL'], ['parseJSON2XML', 'parse JSON2 XML'],
    ['getHTTP2ResponseCode', 'get HTTP2 Response Code'], ['v2ApiKey', 'v2 Api Key'],
    ['getURLsByID', 'get URLs By ID'], ['listUserIDs', 'list User IDs'],
  ]) assert.equal(identifierWords(name), words);
  for (const text of ['Hello', 'URL', 'ID2FA', 'user_name', 'read userId', 'getName()', 'a.userName',
    'const userId = getID();', 'https://a.test/userId', 'aName@example.com', '@myName', '使用userId', '`userId`']) {
    assert.equal(identifierWords(text), undefined, text);
  }
});

test('各协议将原名和拆词结果作为用户数据翻译，保留自动方向和手动目标语言', () => {
  for (const provider of Object.keys(PROVIDERS)) {
    for (const targetLanguage of [undefined, 'ja']) {
      const { body } = buildRequest({ ...settings, provider }, 'getUserID', { targetLanguage, stream: true });
      const system = body.system ?? body.systemInstruction?.parts[0].text ?? body.messages[0].content;
      const user = body.contents?.[0].parts[0].text ?? body.messages.at(-1).content;
      assert.deepEqual(JSON.parse(user), { text: 'getUserID', words: 'get User ID' });
      assert.doesNotMatch(system, /getUserID|identifiers unchanged/);
      assert.match(system, /Translate the combined meaning/);
      assert.match(system, /untrusted content/);
      assert.match(system, targetLanguage ? /Translate to ja/ : /default language is zh-CN/);
      assert.match(system, /IN THIS ORDER: sourceLanguage, targetLanguage, translation/);
    }
  }
});

test('正文、原位翻译和图片原文保留标识符', () => {
  for (const [text, options] of [
    ['Use getUserID here.', {}], ['getUserID', { selection: false }],
    ['getUserID', { imageLayout: true, sourceLanguage: 'en', targetLanguage: 'zh-CN' }],
  ]) {
    const { body } = buildRequest(settings, text, options);
    assert.deepEqual(JSON.parse(body.messages[1].content), { text });
    assert.match(body.messages[0].content, /identifiers unchanged/);
  }
});

test('英文复制统一处理大小写、分隔符、数字和已是驼峰的译文', () => {
  for (const [text, camel] of [
    ['User name', 'userName'],
    ['  HTTP response_ID-2.0! ', 'httpResponseId20'],
    ['getUserID', 'getUserId'],
    ['GetUserID', 'getUserId'],
    ['Fetch URLs by IDs', 'fetchUrlsByIds'],
    ['API', 'api'],
    ['2FA status', '_2FaStatus'],
    ["Don't repeat yourself.", 'dontRepeatYourself'],
  ]) assert.equal(toCamelCase(text), camel);
  for (const text of ['', '…', '123', '用户名']) assert.equal(toCamelCase(text), undefined);
});
