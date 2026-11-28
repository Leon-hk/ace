# ACE — Adaptive Curriculum & Exam Coach

ACE turns lecture PDFs into a chapter-by-chapter learning path. Students practice with quizzes, revisit missed questions, and ask ACE for help with chapter summaries. The interface is in English and accepts both, German and English study material.

## Quick start

Use Node.js 22.12 or newer and run these commands from the repository root.

```sh
npm --prefix frontend ci
npm --prefix frontend run dev -- --port 5173 --strictPort
```

Open [the local demo](http://localhost:5173/?dev=1#/). The development sandbox uses sample data and simulated grading and uploads, so it runs without an account, a backend, or AWS credentials.

## Demo steps

1. In **Dev tools**, choose **One answer to 100%**, then set **Grading** to **Always correct**. This seeds nine correct answers for today.
2. Open **Sandbox course**. Click the book next to **Operating systems fundamentals** to open the study summary, then try **Ask ACE**.
3. Close the summary and click that chapter’s planet. Answer one question, click **Check answer**, then **Finish lesson**. The chapter reaches 100% and the streak increases.
4. To repeat the demo, use **Reset test data**. To test the next local day, use **+1 day**.

## Full local setup

For real PDF processing and saved progress, use Python 3.11+ and configure `backend/.env`:

```dotenv
AWS_REGION=eu-central-1
DYNAMODB_TABLE=your-dynamodb-table
S3_UPLOAD_BUCKET=your-upload-bucket
```

Provide AWS credentials through your local AWS profile or environment. The credentials need access to the S3 bucket, the DynamoDB table (string partition key `userId` and string sort key `recordKey`), and the Amazon Nova Lite and Nova Pro inference profiles in Bedrock.

In a second terminal at the repository root:

```sh
python3 -m venv backend/venv
source backend/venv/bin/activate
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --port 8000
```

Open [the regular app](http://localhost:5173/), create an account, and use **New course** to name a course and upload lecture PDFs. Once they are processed, open the course to see its chapters.
