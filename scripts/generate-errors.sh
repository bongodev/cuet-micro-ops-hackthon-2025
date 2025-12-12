#!/bin/bash

# Script to generate various errors for Sentry testing
# This will create errors that show up in Sentry dashboard

API_BASE_URL="${API_BASE_URL:-http://localhost}"

echo "🔥 Starting Sentry Error Generation..."
echo "Base URL: $API_BASE_URL"
echo ""

# Function to make requests with logging
make_error_request() {
  local method=$1
  local endpoint=$2
  local data=$3
  local description=$4
  
  echo "💥 $description"
  response=$(curl -s -w "\nHTTP_CODE:%{http_code}" -X "$method" "$API_BASE_URL$endpoint" \
    -H "Content-Type: application/json" \
    -d "$data")
  
  http_code=$(echo "$response" | grep "HTTP_CODE" | cut -d':' -f2)
  body=$(echo "$response" | sed '/HTTP_CODE/d')
  
  echo "$body" | jq -r '.error // .message // .' 2>/dev/null || echo "$body"
  echo "   Status: $http_code"
  echo ""
}

# 1. Intentional Sentry test errors (500 errors)
echo "=== Type 1: Sentry Test Errors (500 Internal Server Error) ==="
for i in {1..3}; do
  file_id=$((10000 + i * 1111))
  make_error_request POST "/v1/download/check?sentry_test=true" \
    "{\"file_id\": $file_id}" \
    "Test error #$i for file_id=$file_id"
  sleep 0.5
done

# 2. Validation errors (400 errors)
echo "=== Type 2: Validation Errors (400 Bad Request) ==="

make_error_request POST "/v1/download/check" \
  '{"file_id": 1}' \
  "File ID too small (min: 10000)"

make_error_request POST "/v1/download/check" \
  '{"file_id": 999999999}' \
  "File ID too large (max: 100000000)"

make_error_request POST "/v1/download/check" \
  '{"file_id": "invalid"}' \
  "Invalid file_id type (should be number)"

make_error_request POST "/v1/download/check" \
  '{}' \
  "Missing file_id field"

# 3. Invalid JSON
echo "=== Type 3: Invalid JSON Errors ==="

echo "💥 Malformed JSON request"
curl -s -X POST "$API_BASE_URL/v1/download/check" \
  -H "Content-Type: application/json" \
  -d '{invalid json}' 2>&1 | head -3
echo ""

# 4. Array validation errors
echo "=== Type 4: Array Validation Errors ==="

make_error_request POST "/v1/download/initiate" \
  '{"file_ids": []}' \
  "Empty file_ids array"

make_error_request POST "/v1/download/initiate" \
  '{"file_ids": [1, 2, 3]}' \
  "File IDs too small"

make_error_request POST "/v1/download/initiate" \
  '{}' \
  "Missing file_ids field"

# 5. Rate limit errors (if we hit the limit)
echo "=== Type 5: Rate Limit Test (may trigger 429 errors) ==="
echo "💥 Sending rapid requests to potentially trigger rate limiting..."

for i in {1..20}; do
  curl -s -X POST "$API_BASE_URL/v1/download/check" \
    -H "Content-Type: application/json" \
    -d '{"file_id": 50000}' > /dev/null &
done
wait

echo "✅ Rapid requests completed (check for rate limit errors)"
echo ""

# 6. Multiple test errors in sequence
echo "=== Type 6: Batch Sentry Test Errors ==="
for i in {1..5}; do
  echo -n "."
  curl -s -X POST "$API_BASE_URL/v1/download/check?sentry_test=true" \
    -H "Content-Type: application/json" \
    -d "{\"file_id\": $((20000 + i * 100))}" > /dev/null
  sleep 0.2
done
echo ""
echo "✅ Generated 5 batch test errors"
echo ""

# Summary
echo "========================================"
echo "✅ Error Generation Complete!"
echo "========================================"
echo ""
echo "Errors generated:"
echo "  • 8 Sentry test errors (500 Internal Server Error)"
echo "  • 7 Validation errors (400 Bad Request)"
echo "  • 1 Invalid JSON error"
echo "  • 20 Rapid requests (may include rate limit 429)"
echo ""
echo "📊 Check your Sentry dashboard at:"
echo "   https://sentry.io/organizations/ruet-3c/issues/"
echo ""
echo "🔍 View errors in Grafana metrics:"
echo "   - Grafana: http://localhost:3001"
echo "   - Prometheus: http://localhost:9090"
echo ""
echo "Query for error metrics in Prometheus:"
echo "   sum(http_request_duration_seconds_count{status_code=~\"5..\"})"
echo "   sum(http_request_duration_seconds_count{status_code=~\"4..\"})"
