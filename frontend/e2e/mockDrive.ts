import type { BrowserContext } from "@playwright/test";

/** One Google account's hidden Drive folder, shared by every context given to `connect`. */
export class MockDrive {
  private readonly files = new Map<string, { name: string; modifiedTime: string; body: string }>();
  private revision = 0;

  /** Signs the context in to Google and answers Drive's API in Google's place. */
  async connect(context: BrowserContext): Promise<void> {
    await context.addInitScript(() => {
      localStorage.setItem(
        "appmytrip_drive_session_v1",
        JSON.stringify({
          accessToken: "e2e-fake-token",
          expiresAt: Date.now() + 3_600_000,
          user: { uid: "e2e-user", email: "traveler@example.com", displayName: "Traveler" },
        }),
      );
    });
    await context.route("https://accounts.google.com/**", (route) =>
      route.fulfill({ contentType: "text/javascript", body: "" }),
    );
    await context.route("https://www.googleapis.com/**", (route) => {
      const request = route.request();
      const headers = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "*",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const url = new URL(request.url());
      const id = url.pathname.match(/\/files\/([^/]+)$/)?.[1];
      const body = request.postData() ?? "";
      if (request.method() === "POST") {
        const parts = body.split("\r\n\r\n").slice(1);
        const [metadata, content] = parts.map((part) => part.split("\r\n--")[0] ?? "");
        const newId = `file-${this.files.size + 1}`;
        this.write(newId, (JSON.parse(metadata ?? "") as { name: string }).name, content ?? "");
        return route.fulfill({ json: { id: newId }, headers });
      }
      const file = id ? this.files.get(id) : undefined;
      if (id && !file) return route.fulfill({ status: 404, headers });
      if (id && file && request.method() === "PATCH") {
        this.write(id, file.name, body);
        return route.fulfill({ json: { id }, headers });
      }
      if (file) return route.fulfill({ body: file.body, headers });
      const exactName = url.searchParams.get("q")?.match(/^name = '(.+)'$/)?.[1];
      const files = [...this.files]
        .filter(([, { name }]) => !exactName || name === exactName)
        .map(([fileId, { name, modifiedTime }]) => ({ id: fileId, name, modifiedTime }));
      return route.fulfill({ json: { files }, headers });
    });
  }

  private write(id: string, name: string, body: string): void {
    this.revision += 1;
    const modifiedTime = new Date(Date.UTC(2030, 0, 1) + this.revision * 1000).toISOString();
    this.files.set(id, { name, modifiedTime, body });
  }
}
