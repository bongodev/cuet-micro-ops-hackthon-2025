#!/bin/bash

# Continuous metrics generator
# Runs indefinitely until stopped with Ctrl+C

API_BASE_URL="${API_BASE_URL:-http://localhost}"
INTERVAL="${INTERVAL:-5}"  # seconds between batches

echo "🔄 Starting continuous API load generator..."
echo "Base URL: $API_BASE_URL"
echo "Interval: ${INTERVAL}s between batches"
echo "Press Ctrl+C to stop"
echo ""

# Counter for stats
total_requests=0
batch_num=0

# Trap Ctrl+C to show stats before exit
trap 'echo ""; echo "📊 Total requests sent: $total_requests in $batch_num batches"; exit 0' INT

while true; do
  batch_num=$((batch_num + 1))
  echo "--- Batch #$batch_num ---"
  
  # 1. Health check
  curl -s -X GET "$API_BASE_URL/health" > /dev/null
  total_requests=$((total_requests + 1))
  echo -n "✓"
  
  # 2. Random download checks (3-5 per batch)
  num_checks=$((3 + RANDOM % 3))
  for i in $(seq 1 $num_checks); do
    file_id=$((10000 + RANDOM % 990000))
    curl -s -X POST "$API_BASE_URL/v1/download/check" \
      -H "Content-Type: application/json" \
      -d "{\"file_id\": $file_id}" > /dev/null
    total_requests=$((total_requests + 1))
    echo -n "."
  done
  
  # 3. Initiate a download job (occasionally)
  if [ $((RANDOM % 3)) -eq 0 ]; then
    file_ids="["
    for i in $(seq 1 $((1 + RANDOM % 3))); do
      [ $i -gt 1 ] && file_ids+=", "
      file_ids+=$((10000 + RANDOM % 990000))
    done
    file_ids+="]"
    
    job_response=$(curl -s -X POST "$API_BASE_URL/v1/download/initiate" \
      -H "Content-Type: application/json" \
      -d "{\"file_ids\": $file_ids}")
    total_requests=$((total_requests + 1))
    
    job_id=$(echo "$job_response" | grep -o '"jobId":"[^"]*"' | cut -d'"' -f4)
    
    if [ -n "$job_id" ] && [ "$job_id" != "null" ]; then
      echo -n " [Job:$job_id]"
      
      # Check job status after a short delay
      sleep 1
      curl -s -X GET "$API_BASE_URL/v1/download/status/$job_id" > /dev/null
      total_requests=$((total_requests + 1))
      echo -n "✓"
    fi
  fi
  
  # 4. Occasionally trigger errors for error metrics
  if [ $((RANDOM % 5)) -eq 0 ]; then
    # Invalid file_id
    curl -s -X POST "$API_BASE_URL/v1/download/check" \
      -H "Content-Type: application/json" \
      -d '{"file_id": 1}' > /dev/null
    total_requests=$((total_requests + 1))
    echo -n " [err]"
  fi
  
  echo " ($total_requests total)"
  sleep "$INTERVAL"
done
