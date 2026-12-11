import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchProducts, submitFeedback } from '../api/client';
import {
  CATEGORIES,
  FEEDBACK_TYPES,
  RATINGS,
  RESOLUTION_STATUSES,
} from '../constants/options';

const INITIAL_FORM = {
  productId: '',
  model: '',
  category: '',
  message: '',
  rating: '',
  feedbackType: '',
  usageDuration: '',
  softwareVersion: '',
  usageContext: '',
  issueFrequency: '',
  issueStarted: '',
  usageImpact: '',
  troubleshootingTried: '',
  resolutionStatus: '',
  suggestedImprovement: '',
};

export default function FeedbackPage() {
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedMessage, setSubmittedMessage] = useState('');

  useEffect(() => {
    let active = true;

    async function load() {
      setLoadingProducts(true);
      setLoadError('');
      try {
        const data = await fetchProducts();
        if (active) {
          setProducts(Array.isArray(data?.products) ? data.products : []);
        }
      } catch (err) {
        if (active) {
          setLoadError(
            err.message || 'Could not load products from the backend.'
          );
        }
      } finally {
        if (active) {
          setLoadingProducts(false);
        }
      }
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  const selectedProduct = useMemo(
    () => products.find((p) => p._id === form.productId) || null,
    [products, form.productId]
  );

  const availableModels = selectedProduct?.models || [];
  const isComplaint = form.feedbackType === 'Complaint';
  const trimmedMessageLength = form.message.trim().length;

  function handleProductChange(event) {
    const nextProductId = event.target.value;
    setForm((prev) => ({
      ...prev,
      productId: nextProductId,
      model: '',
    }));
  }

  function handleFeedbackTypeChange(event) {
    const nextType = event.target.value;
    setForm((prev) => {
      if (nextType === 'Complaint') {
        return { ...prev, feedbackType: nextType };
      }
      return {
        ...prev,
        feedbackType: nextType,
        issueFrequency: '',
        issueStarted: '',
        usageImpact: '',
        troubleshootingTried: '',
        resolutionStatus: '',
      };
    });
  }

  function handleFieldChange(field) {
    return (event) => {
      const value = event.target.value;
      setForm((prev) => ({
        ...prev,
        [field]: value,
      }));
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitError('');
    setSubmittedMessage('');

    if (!form.productId) {
      setSubmitError('Please select a product.');
      return;
    }
    if (!form.category) {
      setSubmitError('Please select a category.');
      return;
    }
    const trimmedMessage = form.message.trim();
    if (trimmedMessage.length < 10 || trimmedMessage.length > 2000) {
      setSubmitError(
        'Feedback message must be between 10 and 2000 characters after trimming.'
      );
      return;
    }

    const payload = {
      productId: form.productId,
      model: form.model || null,
      category: form.category,
      message: trimmedMessage,
      rating: form.rating ? Number(form.rating) : null,
      feedbackType: form.feedbackType || null,
      usageDuration: form.usageDuration.trim() || null,
      softwareVersion: form.softwareVersion.trim() || null,
      usageContext: form.usageContext.trim() || null,
      suggestedImprovement: form.suggestedImprovement.trim() || null,
    };

    if (form.feedbackType === 'Complaint') {
      payload.issueFrequency = form.issueFrequency.trim() || null;
      payload.issueStarted = form.issueStarted.trim() || null;
      payload.usageImpact = form.usageImpact.trim() || null;
      payload.troubleshootingTried = form.troubleshootingTried.trim() || null;
      payload.resolutionStatus = form.resolutionStatus || null;
    }

    setSubmitting(true);
    try {
      await submitFeedback(payload);
      setSubmittedMessage('Thanks! Your feedback has been submitted.');
      setForm(INITIAL_FORM);
    } catch (err) {
      setSubmitError(
        err.message || 'Failed to submit feedback. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="page-shell">
      <div className="container">
        <div className="page-header">
          <h1>Give Feedback</h1>
          <Link to="/" className="small-link">
            Back to Home
          </Link>
        </div>

        <div className="panel">
          {loadError && (
            <div className="alert alert-error" role="alert">
              {loadError}
            </div>
          )}

          {submitError && (
            <div className="alert alert-error" role="alert">
              {submitError}
            </div>
          )}

          {submittedMessage && (
            <div className="alert alert-success" role="status">
              {submittedMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="form-grid">
              {/* 1. Product */}
              <div className="form-field">
                <label htmlFor="productId">
                  Product <span className="required-mark">*</span>
                </label>
                <select
                  id="productId"
                  name="productId"
                  value={form.productId}
                  onChange={handleProductChange}
                  disabled={loadingProducts || submitting}
                  required
                >
                  <option value="">
                    {loadingProducts
                      ? 'Loading products...'
                      : 'Select a product'}
                  </option>
                  {products.map((product) => (
                    <option key={product._id} value={product._id}>
                      {product.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Model */}
              <div className="form-field">
                <label htmlFor="model">
                  Model <span className="optional-tag">(Optional)</span>
                </label>
                <select
                  id="model"
                  name="model"
                  value={form.model}
                  onChange={handleFieldChange('model')}
                  disabled={!selectedProduct || submitting}
                >
                  <option value="">
                    {selectedProduct
                      ? 'Select a model (optional)'
                      : 'Select a product first'}
                  </option>
                  {availableModels.map((modelName) => (
                    <option key={modelName} value={modelName}>
                      {modelName}
                    </option>
                  ))}
                </select>
              </div>

              {/* 3. Category */}
              <div className="form-field">
                <label htmlFor="category">
                  Category <span className="required-mark">*</span>
                </label>
                <select
                  id="category"
                  name="category"
                  value={form.category}
                  onChange={handleFieldChange('category')}
                  disabled={submitting}
                  required
                >
                  <option value="">Select a category</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              {/* 5. Overall rating */}
              <div className="form-field">
                <label htmlFor="rating">
                  Overall rating{' '}
                  <span className="optional-tag">(Optional)</span>
                </label>
                <select
                  id="rating"
                  name="rating"
                  value={form.rating}
                  onChange={handleFieldChange('rating')}
                  disabled={submitting}
                >
                  <option value="">Select rating (1 to 5)</option>
                  {RATINGS.map((num) => (
                    <option key={num} value={String(num)}>
                      {num} / 5
                    </option>
                  ))}
                </select>
              </div>

              {/* 6. Feedback type */}
              <div className="form-field">
                <label htmlFor="feedbackType">
                  Feedback type <span className="optional-tag">(Optional)</span>
                </label>
                <select
                  id="feedbackType"
                  name="feedbackType"
                  value={form.feedbackType}
                  onChange={handleFeedbackTypeChange}
                  disabled={submitting}
                >
                  <option value="">Select feedback type</option>
                  {FEEDBACK_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              {/* 7. Usage duration */}
              <div className="form-field">
                <label htmlFor="usageDuration">
                  Usage duration{' '}
                  <span className="optional-tag">(Optional)</span>
                </label>
                <input
                  id="usageDuration"
                  name="usageDuration"
                  type="text"
                  placeholder="e.g., 6 months"
                  value={form.usageDuration}
                  onChange={handleFieldChange('usageDuration')}
                  disabled={submitting}
                  maxLength={150}
                />
              </div>

              {/* 8. Software or firmware version */}
              <div className="form-field">
                <label htmlFor="softwareVersion">
                  Software or firmware version{' '}
                  <span className="optional-tag">(Optional)</span>
                </label>
                <input
                  id="softwareVersion"
                  name="softwareVersion"
                  type="text"
                  placeholder="e.g., iOS 18.2, macOS 15.1"
                  value={form.softwareVersion}
                  onChange={handleFieldChange('softwareVersion')}
                  disabled={submitting}
                  maxLength={150}
                />
              </div>

              {/* 9. Usage context */}
              <div className="form-field">
                <label htmlFor="usageContext">
                  Usage context <span className="optional-tag">(Optional)</span>
                </label>
                <input
                  id="usageContext"
                  name="usageContext"
                  type="text"
                  placeholder="e.g., Daily work, commuting, video calls"
                  value={form.usageContext}
                  onChange={handleFieldChange('usageContext')}
                  disabled={submitting}
                  maxLength={300}
                />
              </div>

              {/* 4. Feedback message */}
              <div className="form-field form-field-full">
                <label htmlFor="message">
                  Feedback message <span className="required-mark">*</span>
                </label>
                <textarea
                  id="message"
                  name="message"
                  placeholder="Describe your experience (10–2000 characters)"
                  value={form.message}
                  onChange={handleFieldChange('message')}
                  disabled={submitting}
                  maxLength={2000}
                  required
                />
                <span className="field-hint">
                  {trimmedMessageLength} / 2000 characters (minimum 10 after
                  trimming)
                </span>
              </div>

              {/* 10–14: Complaint-only fields */}
              {isComplaint && (
                <div className="complaint-section">
                  <p className="complaint-section-title">
                    Complaint Details (Optional)
                  </p>
                  <div className="form-grid">
                    {/* 10. Issue frequency */}
                    <div className="form-field">
                      <label htmlFor="issueFrequency">
                        Issue frequency{' '}
                        <span className="optional-tag">(Optional)</span>
                      </label>
                      <input
                        id="issueFrequency"
                        name="issueFrequency"
                        type="text"
                        placeholder="e.g., Daily, intermittently"
                        value={form.issueFrequency}
                        onChange={handleFieldChange('issueFrequency')}
                        disabled={submitting}
                        maxLength={150}
                      />
                    </div>

                    {/* 11. When the issue started */}
                    <div className="form-field">
                      <label htmlFor="issueStarted">
                        When the issue started{' '}
                        <span className="optional-tag">(Optional)</span>
                      </label>
                      <input
                        id="issueStarted"
                        name="issueStarted"
                        type="text"
                        placeholder="e.g., After updating last week"
                        value={form.issueStarted}
                        onChange={handleFieldChange('issueStarted')}
                        disabled={submitting}
                        maxLength={150}
                      />
                    </div>

                    {/* 12. Impact on usage */}
                    <div className="form-field">
                      <label htmlFor="usageImpact">
                        Impact on usage{' '}
                        <span className="optional-tag">(Optional)</span>
                      </label>
                      <input
                        id="usageImpact"
                        name="usageImpact"
                        type="text"
                        placeholder="e.g., Must charge twice a day"
                        value={form.usageImpact}
                        onChange={handleFieldChange('usageImpact')}
                        disabled={submitting}
                        maxLength={300}
                      />
                    </div>

                    {/* 14. Resolution status */}
                    <div className="form-field">
                      <label htmlFor="resolutionStatus">
                        Resolution status{' '}
                        <span className="optional-tag">(Optional)</span>
                      </label>
                      <select
                        id="resolutionStatus"
                        name="resolutionStatus"
                        value={form.resolutionStatus}
                        onChange={handleFieldChange('resolutionStatus')}
                        disabled={submitting}
                      >
                        <option value="">Is the issue resolved?</option>
                        {RESOLUTION_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* 13. Troubleshooting tried */}
                    <div className="form-field form-field-full">
                      <label htmlFor="troubleshootingTried">
                        Troubleshooting tried{' '}
                        <span className="optional-tag">(Optional)</span>
                      </label>
                      <input
                        id="troubleshootingTried"
                        name="troubleshootingTried"
                        type="text"
                        placeholder="e.g., Restarted device, reset network settings"
                        value={form.troubleshootingTried}
                        onChange={handleFieldChange('troubleshootingTried')}
                        disabled={submitting}
                        maxLength={500}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* 15. Suggested improvement */}
              <div className="form-field form-field-full">
                <label htmlFor="suggestedImprovement">
                  Suggested improvement{' '}
                  <span className="optional-tag">(Optional)</span>
                </label>
                <input
                  id="suggestedImprovement"
                  name="suggestedImprovement"
                  type="text"
                  placeholder="What would make this product better?"
                  value={form.suggestedImprovement}
                  onChange={handleFieldChange('suggestedImprovement')}
                  disabled={submitting}
                  maxLength={1000}
                />
              </div>
            </div>

            <div className="form-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting || loadingProducts}
              >
                {submitting ? 'Submitting...' : 'Submit'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </main>
  );
}
