# Jaeger Distributed Tracing Guide

## Overview
Jaeger is configured in this project to provide distributed tracing for observability. It captures trace data from your API requests through OpenTelemetry instrumentation.

## Access Jaeger UI

**Jaeger URL**: http://localhost:16686

## How It Works

1. **OpenTelemetry Integration**: The API uses OpenTelemetry SDK to send traces to Jaeger
2. **Automatic Instrumentation**: HTTP requests are automatically traced
3. **Trace Context**: Each request gets a unique trace ID and span

## Using Jaeger UI

### 1. **Main Dashboard**
   - Open http://localhost:16686
   - You'll see the Jaeger search interface

### 2. **Search for Traces**
   
   **By Service:**
   - Select Service: `delineate-hackathon-challenge`
   - Click "Find Traces"

   **By Operation:**
   - Operations correspond to HTTP endpoints:
     - `GET /health`
     - `POST /v1/download/check`
     - `POST /v1/download/initiate`
     - `GET /v1/download/status/:jobId`

   **By Tags:**
   - Filter by HTTP method, status code, etc.
   - Example tags:
     - `http.method=POST`
     - `http.status_code=200`
     - `http.status_code=500` (for errors)

### 3. **View Trace Details**

   When you click on a trace, you'll see:
   
   - **Timeline View**: Visual representation of spans
   - **Span Duration**: How long each operation took
   - **Tags**: Metadata about the request (method, URL, status)
   - **Logs**: Event logs within spans
   - **Process Info**: Service information

### 4. **Common Workflows**

   **Finding Slow Requests:**
   1. Set "Min Duration" filter (e.g., 1s)
   2. Click "Find Traces"
   3. Sort by duration to find slowest traces

   **Debugging Errors:**
   1. Search with tag: `error=true`
   2. Or filter by `http.status_code=500`
   3. Click on error traces to see details

   **Analyzing Request Flow:**
   1. Click on any trace
   2. Expand spans to see the full request lifecycle
   3. Check span durations to identify bottlenecks

## Example: Trace a Request

### Generate Test Traffic:
```bash
# Make some API calls to generate traces
curl -X POST http://localhost/v1/download/check \
  -H "Content-Type: application/json" \
  -d '{"file_id": 12345}'

curl -X POST http://localhost/v1/download/initiate \
  -H "Content-Type: application/json" \
  -d '{"file_ids": [10000, 20000, 30000]}'
```

### View in Jaeger:
1. Open http://localhost:16686
2. Service: `delineate-hackathon-challenge`
3. Operation: `POST /v1/download/initiate`
4. Lookback: Last 15 minutes
5. Click "Find Traces"

## Trace Fields Explained

### Span Information:
- **Service Name**: `delineate-hackathon-challenge`
- **Operation Name**: HTTP endpoint (e.g., `POST /v1/download/check`)
- **Duration**: Time taken for the operation
- **Start Time**: When the span began

### Tags Available:
- `http.method`: GET, POST, etc.
- `http.url`: Full request URL
- `http.status_code`: Response status (200, 400, 500)
- `http.route`: API route pattern
- `component`: Component name (hono, http)

### Finding Specific Traces:

**By Request ID:**
- Each request has a `x-request-id` header
- Search using trace ID if you have it

**By Time Range:**
- Adjust "Lookback" dropdown
- Options: 1h, 2h, 6h, 12h, 24h, 2d

**By Duration:**
- Min Duration: Find slow requests (e.g., >5s)
- Max Duration: Find quick requests (e.g., <100ms)

## Advanced Features

### 1. **Compare Traces**
   - Select multiple traces (checkbox)
   - Click "Compare" button
   - See side-by-side comparison

### 2. **System Architecture**
   - Click "System Architecture" tab
   - See service dependency graph
   - Visualize request flow between services

### 3. **Trace Graph**
   - View trace as a graph
   - See parent-child span relationships

## Integration with Other Tools

### Jaeger + Grafana:
- Grafana dashboard can link to Jaeger traces
- Click trace IDs to jump to Jaeger

### Jaeger + Sentry:
- Both capture errors independently
- Cross-reference trace IDs with Sentry events

### Jaeger + Prometheus:
- Prometheus: Metrics (what and how much)
- Jaeger: Traces (why and where)
- Use together for full observability

## Useful Jaeger Queries

1. **All traces in last hour:**
   - Service: `delineate-hackathon-challenge`
   - Lookback: 1h

2. **Failed requests:**
   - Service: `delineate-hackathon-challenge`
   - Tags: `error=true` or `http.status_code=500`

3. **Slow download checks:**
   - Service: `delineate-hackathon-challenge`
   - Operation: `POST /v1/download/check`
   - Min Duration: 1s

4. **Recent traces:**
   - Service: `delineate-hackathon-challenge`
   - Limit Results: 20
   - Sort by: Most Recent

## Tips

1. **Generate Traffic First**: Traces only appear after making API requests
2. **Adjust Lookback**: If you don't see traces, increase the time range
3. **Use Tags**: Filter effectively using tags like status code
4. **Check Dependencies**: Use System Architecture view to understand service flow
5. **Export Traces**: Download JSON for detailed analysis

## Quick Test

Run this to generate traceable requests:

```bash
# Generate some traces
for i in {1..10}; do
  curl -s -X POST http://localhost/v1/download/check \
    -H "Content-Type: application/json" \
    -d "{\"file_id\": $((10000 + i * 1000))}" > /dev/null
done

echo "✅ Generated 10 traces - Check Jaeger UI now!"
```

Then open http://localhost:16686 and search for recent traces.

## Troubleshooting

**No traces showing:**
- Check if API is running: `docker ps | grep delineate-app`
- Verify Jaeger is running: `docker ps | grep jaeger`
- Check OTEL endpoint in .env: `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318`
- Make sure you've made some API requests recently

**Traces are old:**
- Increase lookback time range
- Generate new traffic

**Missing spans:**
- Check API logs: `docker logs delineate-app`
- Verify OpenTelemetry configuration in code

## Resources

- Jaeger UI: http://localhost:16686
- API Docs: http://localhost/docs
- Grafana: http://localhost:3001
- Prometheus: http://localhost:9090
