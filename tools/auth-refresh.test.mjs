import assert from "node:assert/strict";
import { afterEach, beforeEach, it, mock } from "node:test";
import { createJiti } from "jiti";

process.env.PUBLIC_BASE_URL = "https://mait.test";
let handleFetch;
const originalFetch = globalThis.fetch;
globalThis.fetch = (...args) => handleFetch(...args);
const client = await createJiti(import.meta.url).import(
	"../src/libs/api/client.ts",
	{ default: true },
);
globalThis.fetch = originalFetch;

let values;
let writes;
let redirects;
let refreshCalls;
let retryCalls;
function signal() {
	let resolve;
	const promise = new Promise((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

function respondToRefresh(refreshResponse, onRetry) {
	handleFetch = async (input, init) => {
		const request = input instanceof Request ? input : new Request(input, init);
		if (new URL(request.url).pathname.endsWith("/auth/reissue")) {
			refreshCalls++;
			assert.equal(request.credentials, "include");
			return refreshResponse();
		}
		const body = await request.text();
		if (request.headers.get("Authorization") === "Bearer new-token") {
			retryCalls++;
			onRetry?.(body);
			return Response.json({ ok: true });
		}
		return Response.json({ code: "A-003" }, { status: 401 });
	};
}

beforeEach(() => {
	values = new Map([["token", "old-token"]]);
	writes = [];
	redirects = [];
	refreshCalls = 0;
	retryCalls = 0;
	globalThis.localStorage = {
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => {
			writes.push(value);
			values.set(key, value);
		},
		removeItem: (key) => values.delete(key),
	};
	globalThis.window = {
		location: {
			set href(value) {
				redirects.push(value);
			},
		},
	};
	globalThis.fetch = (...args) => handleFetch(...args);
});
afterEach(() => {
	mock.restoreAll();
	globalThis.fetch = originalFetch;
	delete globalThis.localStorage;
	delete globalThis.window;
});

it("만료된 요청은 한 번 재발급하고 원래 POST 본문으로 다시 보낸다", async () => {
	const body = { name: "sample" };
	respondToRefresh(
		() => new Response(null, { headers: { Authorization: "new-token" } }),
		(sent) => assert.deepEqual(JSON.parse(sent), body),
	);
	const result = await client.POST("/sample", { body });
	assert.equal(result.response.status, 200);
	assert.deepEqual(writes, ["new-token"]);
	assert.equal(refreshCalls, 1);
	assert.equal(retryCalls, 1);
});

for (const [scenario, result] of [
	[
		"HTTP 오류",
		() =>
			new Response(null, { status: 401, headers: { Authorization: "ignore" } }),
	],
	["인증 헤더 누락", () => new Response(null, { status: 200 })],
	[
		"네트워크 실패",
		() => {
			throw new TypeError("network error");
		},
	],
]) {
	it(`${scenario}이면 대기 중인 두 요청이 모두 401로 끝난다`, async () => {
		const bothParsed = signal();
		let parsed = 0;
		const readJson = Response.prototype.json;
		mock.method(Response.prototype, "json", async function () {
			const data = await readJson.call(this);
			if (data.code === "A-003" && ++parsed === 2) bothParsed.resolve();
			return data;
		});
		respondToRefresh(async () => {
			await bothParsed.promise;
			return result();
		});
		const responses = await Promise.all([
			client.GET("/one"),
			client.GET("/two"),
		]);
		assert.deepEqual(
			responses.map(({ response }) => response.status),
			[401, 401],
		);
		assert.equal(refreshCalls, 1);
		assert.equal(retryCalls, 0);
		assert.deepEqual(writes, []);
		assert.equal(values.has("token"), false);
		assert.deepEqual(redirects, ["/login"]);
	});
}

it("일반 인증 오류는 재발급하지 않는다", async () => {
	let calls = 0;
	handleFetch = async () => {
		calls++;
		return Response.json({ code: "A-002" }, { status: 401 });
	};
	const result = await client.GET("/sample");
	assert.equal(result.response.status, 401);
	assert.equal(calls, 1);
	assert.equal(values.get("token"), "old-token");
});

it("재발급 후 늦게 도착한 만료 응답도 방금 발급한 토큰으로 재시도한다", async () => {
	const received = signal();
	const release = signal();
	respondToRefresh(
		() => new Response(null, { headers: { Authorization: "new-token" } }),
	);
	const send = handleFetch;
	handleFetch = async (input, init) => {
		if (
			input instanceof Request &&
			input.url.endsWith("/slow") &&
			input.headers.get("Authorization") === "Bearer old-token"
		) {
			received.resolve();
			await release.promise;
		}
		return send(input, init);
	};
	const slow = client.GET("/slow");
	await received.promise;
	assert.equal((await client.GET("/fast")).response.status, 200);
	release.resolve();
	assert.equal((await slow).response.status, 200);
	assert.equal(refreshCalls, 1);
	assert.equal(retryCalls, 2);
});
