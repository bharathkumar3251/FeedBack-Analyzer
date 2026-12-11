# AI Feedback Analyzer for Apple Products

Full-stack application for collecting customer feedback on Apple products (`iPhone`, `MacBook`, `AirPods`), classifying sentiment asynchronously with Google Gemini, caching recurring-issue summaries with Redis, and answering admin questions using Pinecone semantic retrieval + Gemini RAG.

## Project Structure

- `frontend/` — React + Vite client (`/` landing, `/feedback` form, `/admin/login`, `/admin/dashboard`)
- `backend/` — Node.js + Express + Mongoose API with Google Gemini (`@google/genai`), Redis (`redis`), and Pinecone (`@pinecone-database/pinecone`)

## Required Environment Variables (`backend/.env`)

- `PORT` (default `5000`)
- `FRONTEND_ORIGIN` (default `http://localhost:5173`)
- `MONGODB_URI`
- `JWT_SECRET`, `JWT_EXPIRES_IN`
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`
- `AI_API_KEY`, `AI_MODEL` (Google Gemini via `@google/genai`)
- `REDIS_URL` (optional; enables summary caching)
- `PINECONE_API_KEY`, `PINECONE_INDEX` (e.g., `feedback-analyzer`)
- Optional RAG tuning: `PINECONE_NAMESPACE` (default `apple-feedback`), `PINECONE_TOP_K` (default `8`), `PINECONE_SYNC_RETRY_DELAY_MS` (default `60000`)

## Pinecone Indexing & Sync Behavior

- **Index Schema & API**: Uses the `@pinecone-database/pinecone` v9 schema-based Documents API (`index.documents.upsert`, `index.documents.search`, `index.documents.delete`) targeting the dedicated namespace (`PINECONE_NAMESPACE`, default `apple-feedback`).
- **Mapped Fields**: Upserts each review using its stable MongoDB `_id`, `title`, and integrated-embedding field `chunk_text` (mapped to `llama-text-embed-v2`), along with filterable metadata `productId` and `category`.
- **Automatic Sync**:
  - `POST /api/feedback` saves to MongoDB first (`201`) and triggers non-blocking background Pinecone indexing (`vectorSyncStatus: "pending"`). A Pinecone outage never blocks customer feedback submission; failed syncs schedule retries via `vectorNextRetryAt`.
  - `PATCH /api/feedback/:id` updates MongoDB and syncs the updated review to Pinecone (falling back to retry queue if Pinecone is temporarily unavailable).
  - `DELETE /api/feedback/:id` deletes from MongoDB and removes the document ID from Pinecone.
- **Pre-existing MongoDB Reviews & Backfill**:
  - Reviews created before RAG was enabled have no `vectorSyncStatus` (`null`/missing) and are picked up by the background worker as well as the idempotent backfill script:

  ```powershell
  cd backend
  npm run backfill:pinecone
  ```

## RAG Question Answering (`POST /api/insights/ask`)

- **Auth**: Admin Bearer JWT required (`Authorization: Bearer <token>`).
- **Request Body**:
  ```json
  {
    "question": "Which iPhone reviews mention overheating?",
    "productId": "<optional-product-id>",
    "category": "Battery"
  }
  ```
- **Flow**:
  1. Validates `question` (non-blank, max 500 characters) and optional `productId`/`category` filters.
  2. Searches Pinecone (`scoreBy: [{ type: 'embed', field: 'chunk_text', query: question }]`) within the selected filters and namespace.
  3. Loads retrieved IDs from MongoDB while re-applying `productId`/`category` filters so deleted or modified reviews cannot become evidence.
  4. Sends only the question and retrieved MongoDB evidence (marked as untrusted data) to Gemini.
  5. Validates every cited ID against the retrieved MongoDB reviews and returns original MongoDB review messages:
     ```json
     {
       "answer": "One iPhone 16 Pro review reports overheating while fast charging.",
       "sources": [
         {
           "id": "6759...",
           "product": "iPhone",
           "model": "iPhone 16 Pro",
           "category": "Battery",
           "message": "My iPhone 16 Pro gets noticeably warm and overheats when fast charging."
         }
       ]
     }
     ```
  6. Returns an empty `sources: []` with a clear message when evidence is insufficient, and `503` if Pinecone or Gemini is unavailable (never falls back to summarizing all reviews).

## Insights Summary Cache Strategy (`POST /api/insights/summary`)

The `POST /api/insights/summary` endpoint caches validated Gemini summaries in Redis using a single shared client configured from `REDIS_URL` in `backend/.env`.

### Request Flow

1. **Authenticate & Validate**: Verifies the admin Bearer JWT (`requireAdmin`) and validates `productId` and `category` filters.
2. **Fetch Matching Reviews**: Queries MongoDB for matching feedback records (populated with product name, sorted newest first, up to 100 reviews).
3. **Empty Result Fast Path**: If 0 reviews match, returns the empty response (`totalAnalyzed: 0`, `summary: ""`, `recurringIssues: []`) immediately with `X-Cache: BYPASS` without calling Redis or Gemini.
4. **Deterministic Cache Key**: Builds a key from normalized filters, `AI_MODEL`, and a SHA-256 hash of matching reviews sorted by `id` (covering all fields sent to Gemini) so adding, editing, or deleting matching feedback automatically invalidates the key.
5. **Cache Lookup & TTL**:
   - **Hit (`X-Cache: HIT`)**: Returns the cached JSON summary immediately without calling Gemini.
   - **Miss (`X-Cache: MISS`)**: Calls Gemini, validates the summary and cited `reviewIds`, caches only successful validated results with a **600-second TTL** (`EX: 600`), and returns the response. Errors (`503`) are never cached.
6. **Graceful Degradation (`X-Cache: BYPASS`)**: If `REDIS_URL` is unset or Redis is unreachable, falls back to Gemini without breaking summary generation or customer feedback submission.

## Running Backend Tests & Frontend Build

```powershell
cd backend
npm test
```

```powershell
cd frontend
npm run build
```
