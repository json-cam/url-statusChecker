// The Deno runtime provides the global 'fetch' function and 'Deno.serve'
// for creating an HTTP server with minimal dependencies.

/**
 * Interface for the structured result returned by the check.
 */
interface CheckResult {
    url: string;
    status: number;
    statusText: string;
    message: string;
    isUp: boolean;
    error?: string;
}

/**
 * Checks the HTTP status code of a given URL using a HEAD request.
 * It now returns a structured object instead of logging to the console.
 *
 * @param urlString The URL to check.
 * @returns A promise that resolves to a CheckResult object.
 */
async function checkUrlStatus(urlString: string): Promise<CheckResult> {
    const defaultResult: CheckResult = {
        url: urlString,
        status: 0,
        statusText: 'Unknown',
        message: 'Could not complete check.',
        isUp: false,
    };

    try {
        // 1. Basic URL validation
        new URL(urlString);

        // 2. Start timer for request duration tracking (optional but helpful for a SaaS)
        const startTime = performance.now();

        // 3. Fetch the headers only (method: 'HEAD') with a timeout
        const response = await fetch(urlString, {
            method: 'HEAD',
            signal: AbortSignal.timeout(5000) // 5 second timeout
        });

        const status = response.status;
        const statusText = response.statusText || 'Status message unavailable';
        const durationMs = (performance.now() - startTime).toFixed(2);

        // 4. Determine status result
        if (status >= 200 && status < 300) {
            defaultResult.message = `Page is UP! (Success in ${durationMs}ms)`;
            defaultResult.isUp = true;
        } else if (status >= 300 && status < 400) {
            defaultResult.message = `Page redirected (${status}). Follow the 'Location' header.`;
            defaultResult.isUp = true; // Technically up, but redirected
        } else if (status >= 400 && status < 500) {
            defaultResult.message = `Client Error (${status}). Page is UNAVAILABLE.`;
            defaultResult.isUp = false;
        } else if (status >= 500 && status < 600) {
            defaultResult.message = `Server Error (${status}). Page is DOWN.`;
            defaultResult.isUp = false;
        } else {
            defaultResult.message = `Unexpected status code: ${status}.`;
            defaultResult.isUp = false;
        }

        defaultResult.status = status;
        defaultResult.statusText = statusText;

        return defaultResult;

    } catch (error) {
        // Handle common errors like network failure, timeout, or invalid URL
        if (error instanceof TypeError) {
             defaultResult.error = `Invalid URL format or protocol not supported.`;
        } else if (error.name === 'AbortError') {
             defaultResult.error = `Request timed out after 5 seconds.`;
        } else {
            defaultResult.error = `Network Error: Could not reach host or unknown error occurred. Details: ${error.message}`;
        }
        return defaultResult;
    }
}

/**
 * Main HTTP request handler function.
 */
async function handler(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // 1. Define the API endpoint path
    if (url.pathname !== "/api/check") {
        return new Response(
            JSON.stringify({
                message: "Endpoint not found. Use POST or GET /api/check",
            }),
            { status: 404, headers: { "Content-Type": "application/json" } }
        );
    }

    let targetUrl: string;

    // 2. Handle POST request (expected for API)
    if (request.method === "POST") {
        try {
            const body = await request.json();
            targetUrl = body.url;
        } catch {
            return new Response(
                JSON.stringify({ error: "Invalid JSON body or missing 'url' field." }),
                { status: 400, headers: { "Content-Type": "application/json" } }
            );
        }
    } 
    // 3. Handle GET request (optional for simple testing)
    else if (request.method === "GET") {
        targetUrl = url.searchParams.get("url") || "";
    } else {
         return new Response(
            JSON.stringify({ error: `Method ${request.method} not allowed.` }),
            { status: 405, headers: { "Content-Type": "application/json" } }
        );
    }

    if (!targetUrl) {
        return new Response(
            JSON.stringify({ error: "Missing 'url' parameter in query or body." }),
            { status: 400, headers: { "Content-Type": "application/json" } }
        );
    }

    // 4. Run the check and return the structured JSON result
    console.log(`[Request] Checking URL: ${targetUrl}`);
    const result = await checkUrlStatus(targetUrl);
    
    // Set status code based on success/failure for the API response itself
    const httpStatus = result.isUp ? 200 : (result.error ? 500 : result.status);

    return new Response(
        JSON.stringify(result),
        { status: httpStatus, headers: { "Content-Type": "application/json" } }
    );
}

// --- Main Server Execution Block ---

// The Deno.serve function starts the HTTP server.
// It uses Web Standard Request and Response objects.
Deno.serve({ port: 8080 }, handler);
console.log(`Deno server running on http://localhost:8080/`);
console.log(`Use POST or GET on the /api/check endpoint.`);
