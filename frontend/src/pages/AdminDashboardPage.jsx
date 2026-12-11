import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  askAdminInsights,
  clearAuthSession,
  deleteAdminFeedback,
  fetchAdminFeedback,
  fetchProducts,
  getAdminEmail,
  getAuthToken,
  summarizeAdminInsights,
  updateAdminFeedback,
} from '../api/client';
import { CATEGORIES } from '../constants/options';

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const [token] = useState(() => getAuthToken());
  const adminEmail = getAdminEmail();

  const [products, setProducts] = useState([]);
  const [productId, setProductId] = useState('');
  const [category, setCategory] = useState('');

  const [feedbackList, setFeedbackList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [editCategory, setEditCategory] = useState('');
  const [editModel, setEditModel] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [summarizing, setSummarizing] = useState(false);
  const [summaryResult, setSummaryResult] = useState(null);
  const [summaryError, setSummaryError] = useState('');

  const [askQuestion, setAskQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [askResult, setAskResult] = useState(null);
  const [askError, setAskError] = useState('');

  const handleUnauthorized = useCallback(() => {
    clearAuthSession();
    navigate('/admin/login', { replace: true });
  }, [navigate]);

  useEffect(() => {
    if (!token) {
      navigate('/admin/login', { replace: true });
    }
  }, [token, navigate]);

  useEffect(() => {
    if (!token) return;
    let active = true;

    async function loadProducts() {
      try {
        const data = await fetchProducts();
        if (active) {
          setProducts(Array.isArray(data?.products) ? data.products : []);
        }
      } catch (err) {
        if (active) {
          setError(err.message || 'Failed to load products.');
        }
      }
    }

    loadProducts();
    return () => {
      active = false;
    };
  }, [token]);

  const loadFeedback = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const data = await fetchAdminFeedback(token, { productId, category });
      setFeedbackList(Array.isArray(data?.feedback) ? data.feedback : []);
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        handleUnauthorized();
        return;
      }
      setError(err.message || 'Failed to load feedback.');
    } finally {
      setLoading(false);
    }
  }, [token, productId, category, handleUnauthorized]);

  useEffect(() => {
    loadFeedback();
  }, [loadFeedback]);

  function handleLogout() {
    clearAuthSession();
    navigate('/admin/login', { replace: true });
  }

  function startEdit(item) {
    setEditingId(item._id);
    setEditCategory(item.category || '');
    setEditModel(item.model || '');
    setError('');
  }

  function cancelEdit() {
    setEditingId(null);
    setEditCategory('');
    setEditModel('');
  }

  async function saveEdit(id) {
    setSavingEdit(true);
    setError('');
    try {
      const data = await updateAdminFeedback(token, id, {
        category: editCategory,
        model: editModel || null,
      });
      setFeedbackList((prev) =>
        prev.map((row) => (row._id === id ? data.feedback : row))
      );
      cancelEdit();
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        handleUnauthorized();
        return;
      }
      setError(err.message || 'Failed to update feedback.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(id) {
    const confirmed = window.confirm(
      'Are you sure you want to delete this feedback entry? This cannot be undone.'
    );
    if (!confirmed) return;

    setError('');
    try {
      await deleteAdminFeedback(token, id);
      setFeedbackList((prev) => prev.filter((row) => row._id !== id));
      if (editingId === id) {
        cancelEdit();
      }
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        handleUnauthorized();
        return;
      }
      setError(err.message || 'Failed to delete feedback.');
    }
  }

  async function handleSummarize() {
    setSummarizing(true);
    setSummaryError('');
    setSummaryResult(null);

    try {
      const data = await summarizeAdminInsights(token, {
        productId,
        category,
      });
      setSummaryResult(data);
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        handleUnauthorized();
        return;
      }
      setSummaryError(err.message || 'Failed to generate AI summary.');
    } finally {
      setSummarizing(false);
    }
  }

  async function handleAsk(event) {
    event.preventDefault();
    const trimmedQuestion = askQuestion.trim();
    if (!trimmedQuestion) {
      setAskError('Please enter a question about feedback.');
      setAskResult(null);
      return;
    }

    setAsking(true);
    setAskError('');
    setAskResult(null);

    try {
      const data = await askAdminInsights(token, {
        question: trimmedQuestion,
        productId,
        category,
      });
      setAskResult(data);
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        handleUnauthorized();
        return;
      }
      setAskError(err.message || 'Failed to answer question.');
    } finally {
      setAsking(false);
    }
  }

  if (!token) {
    return null;
  }

  return (
    <main className="page-shell">
      <div className="container-wide">
        <div className="page-header">
          <div>
            <h1>Admin Dashboard</h1>
            {adminEmail && (
              <span className="field-hint">Signed in as {adminEmail}</span>
            )}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleLogout}
          >
            Logout
          </button>
        </div>

        <div className="panel">
          <div className="toolbar">
            <div className="form-field">
              <label htmlFor="filter-product">Product</label>
              <select
                id="filter-product"
                value={productId}
                onChange={(e) => {
                  setProductId(e.target.value);
                  setSummaryResult(null);
                  setSummaryError('');
                  setAskResult(null);
                  setAskError('');
                }}
              >
                <option value="">All Products</option>
                {products.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="filter-category">Category</label>
              <select
                id="filter-category"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setSummaryResult(null);
                  setSummaryError('');
                  setAskResult(null);
                  setAskError('');
                }}
              >
                <option value="">All Categories</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSummarize}
                disabled={summarizing}
              >
                {summarizing ? 'Summarizing...' : 'Summarize'}
              </button>
            </div>
          </div>

          <form className="ask-form" onSubmit={handleAsk} noValidate>
            <div className="form-field">
              <label htmlFor="ask-question">Ask about feedback</label>
              <input
                id="ask-question"
                type="text"
                placeholder="e.g., Which iPhone reviews mention overheating?"
                value={askQuestion}
                onChange={(e) => setAskQuestion(e.target.value)}
                disabled={asking}
                maxLength={500}
              />
            </div>
            <div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={asking}
              >
                {asking ? 'Asking...' : 'Ask'}
              </button>
            </div>
          </form>

          {error && (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          )}

          {askError && (
            <div className="alert alert-error" role="alert">
              {askError}
            </div>
          )}

          {askResult && (
            <div className="summary-box">
              <h2>Answer</h2>
              <p style={{ margin: 0 }}>{askResult.answer}</p>
              {Array.isArray(askResult.sources) &&
              askResult.sources.length > 0 ? (
                <ul className="issue-list">
                  {askResult.sources.map((src) => (
                    <li key={src.id}>
                      <strong>
                        {src.product || 'Unknown'}
                        {src.model ? ` (${src.model})` : ''} — {src.category}
                      </strong>
                      <div>{src.message}</div>
                      <div className="issue-ids">Review ID: {src.id}</div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="field-hint" style={{ marginTop: '0.5rem' }}>
                  No supporting reviews cited.
                </p>
              )}
            </div>
          )}

          {summaryError && (
            <div className="alert alert-error" role="alert">
              {summaryError}
            </div>
          )}

          {summaryResult && (
            <div className="summary-box">
              <h2>AI Summary ({summaryResult.totalAnalyzed} matching reviews)</h2>
              {summaryResult.totalAnalyzed === 0 ? (
                <p style={{ margin: 0 }}>
                  {summaryResult.message ||
                    'No feedback matches the selected filters.'}
                </p>
              ) : (
                <>
                  <p style={{ margin: 0 }}>{summaryResult.summary}</p>
                  {Array.isArray(summaryResult.recurringIssues) &&
                  summaryResult.recurringIssues.length > 0 ? (
                    <ul className="issue-list">
                      {summaryResult.recurringIssues.map((issue, idx) => (
                        <li key={`${issue.title}-${idx}`}>
                          <strong>{issue.title}</strong>
                          {issue.description ? ` — ${issue.description}` : ''}
                          <div className="issue-ids">
                            Review IDs: {issue.reviewIds.join(', ')}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="field-hint" style={{ marginTop: '0.5rem' }}>
                      No recurring issues identified across the selected
                      reviews.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {loading ? (
            <p>Loading feedback...</p>
          ) : feedbackList.length === 0 ? (
            <div className="alert alert-info" style={{ marginBottom: 0 }}>
              No feedback entries match the current filters.
            </div>
          ) : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Model</th>
                    <th>Category</th>
                    <th>Message</th>
                    <th>Sentiment</th>
                    <th>Analysis Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {feedbackList.map((item) => {
                    const isEditing = editingId === item._id;
                    const rowModels = item.product?.models || [];

                    return (
                      <tr key={item._id}>
                        <td>{item.product?.name || 'Unknown'}</td>
                        <td>
                          {isEditing ? (
                            <select
                              aria-label="Edit model"
                              value={editModel}
                              onChange={(e) => setEditModel(e.target.value)}
                              disabled={savingEdit}
                            >
                              <option value="">None</option>
                              {rowModels.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                          ) : (
                            item.model || '—'
                          )}
                        </td>
                        <td>
                          {isEditing ? (
                            <select
                              aria-label="Edit category"
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value)}
                              disabled={savingEdit}
                            >
                              {CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                          ) : (
                            item.category
                          )}
                        </td>
                        <td className="message-cell">{item.message}</td>
                        <td>{item.sentiment || '—'}</td>
                        <td>
                          <span className="status-badge">
                            {item.analysisStatus}
                          </span>
                        </td>
                        <td>
                          <div className="actions-cell">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => saveEdit(item._id)}
                                  disabled={savingEdit}
                                >
                                  {savingEdit ? 'Saving...' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={cancelEdit}
                                  disabled={savingEdit}
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => startEdit(item)}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => handleDelete(item._id)}
                                >
                                  Delete
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
