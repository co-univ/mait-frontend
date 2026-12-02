import createClient, { type Middleware } from "openapi-fetch";
import type { paths } from "@/libs/types/api";

const API_BASE_URL = process.env.PUBLIC_BASE_URL || "";

let pendingRefresh: Promise<string | null> | undefined;
let lastRefresh: { previous: string; current: string } | undefined;
const retryBodies = new WeakMap<Request, Request>();

async function refreshAccessToken(
	originalToken: string,
): Promise<string | null> {
	try {
		const response = await fetch(`${API_BASE_URL}/api/v1/auth/reissue`, {
			method: "POST",
			credentials: "include",
		});
		const newToken = response.headers.get("Authorization")?.trim();
		if (!response.ok || !newToken) {
			throw new Error("액세스 토큰을 재발급할 수 없습니다.");
		}
		if (localStorage.getItem("token") !== originalToken) {
			return null;
		}
		localStorage.setItem("token", newToken);
		lastRefresh = { previous: originalToken, current: newToken };
		return newToken;
	} catch {
		if (localStorage.getItem("token") === originalToken) {
			lastRefresh = undefined;
			localStorage.removeItem("token");
			window.location.href = "/login";
		}
		return null;
	}
}

const authMiddleware: Middleware = {
	onRequest({ request }) {
		if (request.url.includes("/auth/access-token")) {
			return request;
		}

		const token = localStorage.getItem("token");
		if (token) {
			request.headers.set("Authorization", `Bearer ${token}`);
			if (request.body) {
				// fetch가 본문을 소비하기 전에 재시도용 사본을 보관한다.
				retryBodies.set(request, request.clone());
			}
		}
		return request;
	},

	async onResponse({ request, response }) {
		const retry = retryBodies.get(request) ?? request;
		retryBodies.delete(request);
		if (response.status !== 401 || request.url.includes("/auth/reissue")) {
			return response;
		}

		const errorData = await response
			.clone()
			.json()
			.catch(() => null);
		if (errorData?.code !== "A-003") {
			return response;
		}

		const authorization = request.headers.get("Authorization");
		const currentToken = localStorage.getItem("token");
		if (!currentToken) return response;

		let retryToken = currentToken;
		if (authorization === `Bearer ${currentToken}`) {
			pendingRefresh ??= refreshAccessToken(currentToken).finally(() => {
				pendingRefresh = undefined;
			});
			const issued = await pendingRefresh;
			if (!issued || issued !== localStorage.getItem("token")) return response;
			retryToken = issued;
		} else if (
			lastRefresh?.current !== currentToken ||
			authorization !== `Bearer ${lastRefresh.previous}`
		) {
			return response;
		}

		retry.headers.set("Authorization", `Bearer ${retryToken}`);
		return fetch(retry);
	},
};

const zeroPathParamMiddleware: Middleware = {
	onRequest({ request }) {
		const url = new URL(request.url);
		const segments = url.pathname.split("/");

		if (segments.some((seg) => seg === "0")) {
			return new Response(JSON.stringify({ isSuccess: false, data: null }), {
				status: 200,
				headers: { "Content-Type": "application/json" },
			});
		}
	},
};

//
//
//

const apiClient = createClient<paths>({
	baseUrl: process.env.PUBLIC_BASE_URL || "",
	credentials: "include",
});

apiClient.use(zeroPathParamMiddleware);
apiClient.use(authMiddleware);

export default apiClient;
