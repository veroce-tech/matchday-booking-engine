import { IncomingMessage, ServerResponse } from "node:http"
import { Socket } from "node:net"

const NULL_BODY_STATUS_CODES = new Set([101, 204, 205, 304])

const buildNodeHeaders = (request, context, url) => {
  const headers = {}
  for (const [key, value] of request.headers.entries()) {
    headers[key.toLowerCase()] = value
  }
  if (!headers.host) {
    headers.host = url.host
  }
  if (context?.ip) {
    if (!headers["x-nf-client-connection-ip"]) {
      headers["x-nf-client-connection-ip"] = context.ip
    }
    if (!headers["x-forwarded-for"]) {
      headers["x-forwarded-for"] = context.ip
    }
  }
  return headers
}

const toFetchHeaders = (rawHeaders) => {
  const headers = new Headers()
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (value === undefined) continue
    if (key.toLowerCase() === "transfer-encoding") continue
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, String(item))
      }
    } else {
      headers.set(key, String(value))
    }
  }
  return headers
}

export const createNetlifyHandler = (app) => async (request, context) => {
  const url = new URL(request.url)

  if (url.pathname === "/socket.io" || url.pathname.startsWith("/socket.io/")) {
    return new Response(
      JSON.stringify({
        message: "Live WebSockets are not available on Netlify Functions.",
      }),
      {
        status: 404,
        headers: { "content-type": "application/json; charset=utf-8" },
      },
    )
  }

  const headers = buildNodeHeaders(request, context, url)
  const method = request.method.toUpperCase()
  const hasBody = method !== "GET" && method !== "HEAD" && request.body !== null
  const bodyBuffer = hasBody ? Buffer.from(await request.arrayBuffer()) : null

  if (bodyBuffer && !headers["content-length"]) {
    headers["content-length"] = String(bodyBuffer.byteLength)
  }

  const socket = new Socket()
  Object.defineProperty(socket, "remoteAddress", {
    value: context?.ip || headers["x-nf-client-connection-ip"] || "127.0.0.1",
    configurable: true,
  })
  Object.defineProperty(socket, "encrypted", {
    value: url.protocol === "https:",
    configurable: true,
  })

  const nodeReq = new IncomingMessage(socket)
  nodeReq.method = method
  nodeReq.url = `${url.pathname}${url.search}`
  nodeReq.headers = headers
  nodeReq.httpVersion = "1.1"
  nodeReq.httpVersionMajor = 1
  nodeReq.httpVersionMinor = 1
  if (bodyBuffer && bodyBuffer.byteLength > 0) {
    nodeReq.push(bodyBuffer)
  }
  nodeReq.push(null)

  const nodeRes = new ServerResponse(nodeReq)
  const chunks = []
  let ended = false
  let headersSentFlag = false

  Object.defineProperty(nodeRes, "headersSent", {
    get: () => headersSentFlag,
    configurable: true,
  })
  Object.defineProperty(nodeRes, "writableEnded", {
    get: () => ended,
    configurable: true,
  })

  return new Promise((resolve, reject) => {
    let settled = false
    const finishResponse = () => {
      if (settled) return
      settled = true
      const status = nodeRes.statusCode || 200
      const responseHeaders = toFetchHeaders(nodeRes.getHeaders())
      const payload = NULL_BODY_STATUS_CODES.has(status)
        ? null
        : Buffer.concat(chunks)
      resolve(new Response(payload, { status, headers: responseHeaders }))
    }

    nodeRes.writeHead = (statusCode, statusMessage, headHeaders) => {
      nodeRes.statusCode = statusCode
      const headerMap =
        typeof statusMessage === "object" && statusMessage !== null
          ? statusMessage
          : headHeaders
      if (headerMap && typeof headerMap === "object") {
        for (const [key, value] of Object.entries(headerMap)) {
          if (value !== undefined) nodeRes.setHeader(key, value)
        }
      }
      headersSentFlag = true
      return nodeRes
    }

    nodeRes.write = (chunk, encoding, callback) => {
      headersSentFlag = true
      if (chunk !== undefined && chunk !== null) {
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(
                String(chunk),
                typeof encoding === "string" ? encoding : "utf8",
              ),
        )
      }
      if (typeof encoding === "function") {
        encoding()
      } else if (typeof callback === "function") {
        callback()
      }
      return true
    }

    nodeRes.end = (chunk, encoding, callback) => {
      headersSentFlag = true
      ended = true
      if (
        chunk !== undefined &&
        chunk !== null &&
        typeof chunk !== "function"
      ) {
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(
                String(chunk),
                typeof encoding === "string" ? encoding : "utf8",
              ),
        )
      }
      if (typeof chunk === "function") {
        chunk()
      } else if (typeof encoding === "function") {
        encoding()
      } else if (typeof callback === "function") {
        callback()
      }
      nodeRes.emit("finish")
      finishResponse()
      return nodeRes
    }

    nodeRes.on("error", (error) => {
      if (settled) return
      settled = true
      reject(error)
    })

    try {
      app(nodeReq, nodeRes)
    } catch (error) {
      if (!settled) {
        settled = true
        reject(error)
      }
    }
  })
}
