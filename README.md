# AI Feedback Analyzer for Apple Products

Customers can submit feedback about iPhone, MacBook and AirPods through a single form. Admins can filter reviews by product or category, check sentiment, summarize recurring issues and ask questions backed by the original reviews.

[Open the feedback form](https://feed-back-analyzer.vercel.app/feedback) · [Admin login](https://feed-back-analyzer.vercel.app/admin/login) · [API health](https://feedback-analyzer-4abb.onrender.com/api/health)

## How it works

A customer selects **iPhone → Battery** and writes, “My phone gets hot while charging.” Express saves the review in MongoDB and confirms submission. A background worker sends the review to Gemini for sentiment classification and indexes it in Pinecone for semantic search. If either provider is temporarily unavailable, the saved review remains available for retry.

| Admin action | What happens |
| --- | --- |
| Filter reviews | Select a product, a category or both to narrow the feedback table. |
| Edit or delete | Correct a review’s category or model, or remove the review. |
| Summarize | Gemini summarizes up to 100 recent matching reviews and cites the review IDs behind each issue. Redis caches successful summaries for 10 minutes. |
| Ask about feedback | Ask “Which reviews mention overheating?” Pinecone retrieves relevant reviews. The backend checks them against MongoDB before Gemini answers with supporting messages and review IDs. |

## Architecture

The customer form and admin dashboard share one React frontend on Vercel. Both call a modular Express API on Render. The backend handles authentication, products, feedback and AI insights.

```mermaid
flowchart TD
    Customer["Customer"] --> Form["Feedback form"]
    Admin["Admin"] --> Dashboard["Admin dashboard"]

    subgraph Frontend["React frontend · Vercel"]
        Form
        Dashboard
    end

    subgraph Backend["Node.js backend · Render"]
        API["Express API"]
        Worker["Background worker"]
    end

    Form -->|Submit review| API
    Dashboard -->|Filter, summarize or ask| API

    API -->|Read and write reviews| DB[("MongoDB Atlas")]
    API -->|Cache summaries| Cache[("Redis")]
    API -->|Retrieve relevant reviews| Search["Pinecone"]
    API -->|Generate summaries and answers| Gemini["Google Gemini"]

    Worker -->|Read pending reviews and save results| DB
    Worker -->|Index reviews| Search
    Worker -->|Classify sentiment| Gemini
```

## Technology stack

| Component | Technology |
| --- | --- |
| Frontend | React, Vite and React Router |
| Backend | Node.js, Express and Mongoose |
| Database | MongoDB Atlas |
| AI | Google Gemini for sentiment, summaries and answers |
| Vector search | Pinecone for feedback retrieval |
| Cache | Redis for filtered summaries |
| Testing and CI | Jest, Supertest, npm dependency audits and GitHub Actions |
| Deployment | Vercel for the frontend and Render for the backend |
