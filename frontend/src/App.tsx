import { useState, useEffect } from "react";
import * as Sentry from "@sentry/react";
import "./App.css";

interface HealthStatus {
  status: "healthy" | "unhealthy";
  checks: {
    storage: "ok" | "error";
  };
}

interface JobStatus {
  jobId: string;
  state: "pending" | "processing" | "completed" | "failed" | "unknown";
  progress?: number;
  fileId?: number;
  error?: string;
  downloadUrl?: string;
  size?: number;
}

function App() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [jobs, setJobs] = useState<JobStatus[]>([]);
  const [testFileId, setTestFileId] = useState<number>(70000);
  const [loading, setLoading] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  // Fetch health status
  useEffect(() => {
    const fetchHealth = async () => {
      try {
        const response = await fetch("/health");
        const data = await response.json();
        setHealth(data);
      } catch (error) {
        console.error("Failed to fetch health:", error);
        Sentry.captureException(error);
      }
    };

    fetchHealth();
    const interval = setInterval(fetchHealth, 10000);
    return () => clearInterval(interval);
  }, []);

  // Poll job statuses
  useEffect(() => {
    if (jobs.length === 0) return;

    const pollJobs = async () => {
      const updatedJobs = await Promise.all(
        jobs.map(async (job) => {
          if (job.state === "completed" || job.state === "failed") {
            return job;
          }

          try {
            const response = await fetch(`/v1/download/status/${job.jobId}`);
            if (response.ok) {
              return await response.json();
            }
          } catch (error) {
            console.error(`Failed to fetch status for ${job.jobId}:`, error);
          }
          return job;
        }),
      );
      setJobs(updatedJobs);
    };

    const interval = setInterval(pollJobs, 2000);
    return () => clearInterval(interval);
  }, [jobs]);

  const handleInitiateDownload = async () => {
    setLoading(true);
    setLastError(null);

    try {
      const response = await fetch("/v1/download/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file_ids: [testFileId] }),
      });

      if (!response.ok) throw new Error("Failed to initiate download");

      const data = await response.json();
      const newJob: JobStatus = {
        jobId: data.jobId,
        state: "pending",
        fileId: testFileId,
      };

      setJobs((prev) => [newJob, ...prev]);

      // Increment file ID for next test
      setTestFileId((prev) => prev + 1);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : "Unknown error";
      setLastError(errorMsg);
      Sentry.captureException(error);
    } finally {
      setLoading(false);
    }
  };

  const handleTestError = () => {
    try {
      throw new Error("Test error for Sentry demo");
    } catch (error) {
      Sentry.captureException(error);
      setLastError("Test error captured in Sentry!");
    }
  };

  const getStateColor = (state: string) => {
    switch (state) {
      case "completed":
        return "#4ade80";
      case "failed":
        return "#ef4444";
      case "processing":
        return "#3b82f6";
      case "pending":
        return "#a855f7";
      default:
        return "#6b7280";
    }
  };

  return (
    <div className="app">
      <header className="header">
        <h1>🔍 Delineate Hackathon - Observability Dashboard</h1>
        <p>CUET Micro-Ops 2025</p>
      </header>

      <div className="container">
        {/* Health Status Section */}
        <section className="card">
          <h2>System Health</h2>
          {health ? (
            <div className="health-status">
              <div className={`status-badge ${health.status}`}>
                {health.status === "healthy" ? "✅" : "❌"}{" "}
                {health.status.toUpperCase()}
              </div>
              <div className="health-checks">
                <div>
                  Storage:{" "}
                  <span className={health.checks.storage}>
                    {health.checks.storage}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <p>Loading...</p>
          )}
        </section>

        {/* Download Jobs Section */}
        <section className="card">
          <h2>Download Jobs</h2>

          <div className="test-controls">
            <input
              type="number"
              value={testFileId}
              onChange={(e) => setTestFileId(Number(e.target.value))}
              min="10000"
              max="100000000"
            />
            <button onClick={handleInitiateDownload} disabled={loading}>
              {loading ? "Initiating..." : "Initiate Test Download"}
            </button>
            <button onClick={handleTestError} className="error-btn">
              Test Sentry Error
            </button>
          </div>

          {lastError && <div className="error-message">⚠️ {lastError}</div>}

          <div className="jobs-list">
            {jobs.length === 0 ? (
              <p className="empty-state">
                No jobs yet. Initiate a test download!
              </p>
            ) : (
              jobs.map((job) => (
                <div key={job.jobId} className="job-card">
                  <div className="job-header">
                    <span className="job-id">
                      Job: {job.jobId.slice(0, 8)}...
                    </span>
                    <span
                      className="job-state"
                      style={{ backgroundColor: getStateColor(job.state) }}
                    >
                      {job.state}
                    </span>
                  </div>

                  <div className="job-details">
                    <div>File ID: {job.fileId}</div>

                    {job.progress !== undefined && (
                      <div className="progress-bar">
                        <div
                          className="progress-fill"
                          style={{ width: `${job.progress}%` }}
                        />
                        <span className="progress-text">{job.progress}%</span>
                      </div>
                    )}

                    {job.error && (
                      <div className="job-error">❌ {job.error}</div>
                    )}

                    {job.state === "completed" && (
                      <div className="job-actions">
                        <div className="download-info">
                          ✅ Download completed successfully!
                          {job.size && (
                            <span>
                              {" "}
                              Size: {(job.size / 1024).toFixed(2)} KB
                            </span>
                          )}
                        </div>
                        {/* Download button disabled - presigned URLs use internal Docker hostname */}
                        {/* To enable: Configure S3_PUBLIC_ENDPOINT for external access */}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* External Links Section */}
        <section className="card">
          <h2>Monitoring & Observability</h2>
          <div className="links-grid">
            <a
              href="http://localhost:9090"
              target="_blank"
              rel="noopener noreferrer"
              className="link-card"
            >
              <span className="link-icon">📊</span>
              <div>
                <h3>Prometheus</h3>
                <p>Metrics & Queries</p>
              </div>
            </a>
            <a
              href="http://localhost:3001"
              target="_blank"
              rel="noopener noreferrer"
              className="link-card"
            >
              <span className="link-icon">📈</span>
              <div>
                <h3>Grafana</h3>
                <p>Dashboards (admin/admin123)</p>
              </div>
            </a>
            <a
              href="http://localhost:16686"
              target="_blank"
              rel="noopener noreferrer"
              className="link-card disabled"
              title="Jaeger is internal only - not exposed in production"
            >
              <span className="link-icon">🔍</span>
              <div>
                <h3>Jaeger</h3>
                <p>Internal Only (Not Exposed)</p>
              </div>
            </a>
            <a
              href="http://localhost:3000/docs"
              target="_blank"
              rel="noopener noreferrer"
              className="link-card"
              title="API docs only available in development mode"
            >
              <span className="link-icon">📚</span>
              <div>
                <h3>API Docs</h3>
                <p>Dev Mode Only</p>
              </div>
            </a>
          </div>
        </section>

        {/* Sentry Info */}
        <section className="card sentry-info">
          <h2>🐛 Sentry Integration</h2>
          <p>✅ Errors are automatically captured and reported to Sentry.</p>
          <p>🔍 Session Replay and Performance Monitoring Active</p>
          <small>
            Click "Test Sentry Error" above to trigger a test error and see it
            in your Sentry dashboard.
          </small>
        </section>
      </div>

      <footer className="footer">
        <p>
          CUET Micro-Ops Hackathon 2025 | Challenge 4: Observability Dashboard
        </p>
      </footer>
    </div>
  );
}

export default Sentry.withProfiler(App);
