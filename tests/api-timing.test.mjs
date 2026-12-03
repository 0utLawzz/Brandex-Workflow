import test from 'node:test';
import assert from 'node:assert/strict';
import { instrumentApiResponse } from '../lib/api-timing.ts';

test('Preview API timing logs only route, status, and duration for every response', () => {
  const previousEnvironment = process.env.VERCEL_ENV;
  const previousInfo = console.info;
  const previousWarn = console.warn;
  const info = [];
  const warnings = [];
  try {
    process.env.VERCEL_ENV = 'preview';
    console.info = message => info.push(String(message));
    console.warn = message => warnings.push(String(message));

    const response = instrumentApiResponse(new Response('ignored response body'), '/api/database', performance.now() - 12);

    assert.match(response.headers.get('Server-Timing'), /^app;dur=\d+\.\d$/);
    assert.equal(info.length, 1);
    assert.match(info[0], /^\[api-timing\] route=\/api\/database status=200 duration_ms=\d+$/);
    assert.equal(warnings.length, 0);
    assert.doesNotMatch(info[0], /ignored response body|user|email|payload/i);
  } finally {
    if (previousEnvironment === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previousEnvironment;
    console.info = previousInfo;
    console.warn = previousWarn;
  }
});

test('Non-Preview environments log only slow responses', () => {
  const previousEnvironment = process.env.VERCEL_ENV;
  const previousInfo = console.info;
  const previousWarn = console.warn;
  const info = [];
  const warnings = [];
  try {
    process.env.VERCEL_ENV = 'production';
    console.info = message => info.push(String(message));
    console.warn = message => warnings.push(String(message));

    instrumentApiResponse(new Response(null), '/api/clients', performance.now() - 10);
    instrumentApiResponse(new Response(null), '/api/clients', performance.now() - 800);

    assert.equal(info.length, 0);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /^\[slow-api\] route=\/api\/clients status=200 duration_ms=\d+$/);
  } finally {
    if (previousEnvironment === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previousEnvironment;
    console.info = previousInfo;
    console.warn = previousWarn;
  }
});
