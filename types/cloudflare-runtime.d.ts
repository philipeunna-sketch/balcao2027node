type RuntimeBoundValue = string | number | boolean | null | Uint8Array | Date;

interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: {
    changes: number;
    last_row_id: number;
    duration?: number;
  };
}

interface D1PreparedStatement {
  bind(...values: RuntimeBoundValue[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
  exec(query: string): Promise<{ count: number; duration: number }>;
}

interface R2ObjectBody {
  body: ReadableStream<Uint8Array> | null;
  httpEtag: string;
  size?: number;
  writeHttpMetadata(headers: Headers): void;
}

interface R2UploadedPart {partNumber:number;etag:string;}
interface R2MultipartUpload {
 uploadPart(partNumber:number,value:ArrayBuffer|ArrayBufferView):Promise<R2UploadedPart>;
 complete(parts:R2UploadedPart[]):Promise<unknown>;
 abort():Promise<void>;
}
interface R2Bucket {
  list?(options?:{prefix?:string;cursor?:string;limit?:number}):Promise<{objects:Array<{key:string;size:number;etag?:string}>;truncated:boolean;cursor?:string}>;
  delete?(keys:string|string[]):Promise<void>;
  createMultipartUpload?(key:string,options?:{httpMetadata?:{contentType?:string;cacheControl?:string};customMetadata?:Record<string,string>}):Promise<R2MultipartUpload>;
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | Blob | ReadableStream | string,
    options?: {
      httpMetadata?: { contentType?: string; cacheControl?: string };
      customMetadata?: Record<string, string>;
      onlyIf?: {etagDoesNotMatch?:string;etagMatches?:string};
    },
  ): Promise<unknown>;
  get(key: string, options?: {range?:{offset:number;length:number}}): Promise<R2ObjectBody | null>;
}

interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

declare module "cloudflare:workers" {
  export const env: {
    DB: D1Database;
    BUCKET: R2Bucket;
    IMAGES?: unknown;
  };
}

declare module "cloudflare:sockets" {
  export function connect(
    address: { hostname: string; port: number },
    options: { secureTransport: "on" | "starttls" },
  ): unknown;
}

declare class HTMLRewriter {
  on(selector: string, handler: {element(element: {append(content: string, options: {html: boolean}): void}): void}): HTMLRewriter;
  transform(response: Response): Response;
}
