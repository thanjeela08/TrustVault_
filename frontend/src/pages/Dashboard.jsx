
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  LayoutDashboard,
  Files,
  Users,
  UploadCloud,
  Search,
  LogOut,
  FileText,
  Image,
  Eye,
  Download,
  Share2,
  X,
  Menu,
  LockKeyhole,
  ArrowUpRight,
  HardDrive,
  Activity,
  Trash2,
} from "lucide-react";

import api from "../services/api";
import "./Dashboard.css";

function formatBytes(bytes) {
  if (!bytes) return "0 Bytes";

  const units = ["Bytes", "KB", "MB", "GB"];
  const index = Math.floor(Math.log(bytes) / Math.log(1024));

  return `${(bytes / Math.pow(1024, index)).toFixed(1)} ${units[index]}`;
}

function formatDate(date) {
  if (!date) return "—";

  return new Date(date).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

async function getErrorMessage(error, fallback) {
  let data = error.response?.data;
  if (data instanceof Blob) {
    try {
      data = JSON.parse(await data.text());
    } catch {
      data = null;
    }
  }
  if (data?.message) return data.message;
  if (error.response?.status === 403) return "You do not have permission to access this document.";
  return fallback;
}

function Dashboard() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
 const [myShares, setMyShares] = useState([]);
const [revokingShareId, setRevokingShareId] = useState("");
const [revokeTarget, setRevokeTarget] = useState(null);
const [auditEvents, setAuditEvents] = useState([]);
const [auditAction, setAuditAction] = useState("");
const [auditDocument, setAuditDocument] = useState("");
const [auditFrom, setAuditFrom] = useState("");
const [auditTo, setAuditTo] = useState("");
const [pendingDelete, setPendingDelete] = useState(null);
const [deletingDocumentId, setDeletingDocumentId] = useState("");
const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
const [loggingOut, setLoggingOut] = useState(false);
  const [user, setUser] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [sharedDocuments, setSharedDocuments] = useState([]);

  const [activeTab, setActiveTab] = useState("overview");
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const [message, setMessage] = useState({
    type: "",
    text: "",
  });

  const [shareTarget, setShareTarget] = useState(null);
  const [shareDocumentId, setShareDocumentId] = useState("");
  const [shareEmail, setShareEmail] = useState("");
  const [sharePermission, setSharePermission] = useState("view");
  const [sharing, setSharing] = useState(false);

  // Verify the session and load dashboard information.
  useEffect(() => {
    let mounted = true;

    const initializeDashboard = async () => {
      try {
        const currentUser = await api.get("/auth/me", { timeout: 12000 });

        if (!mounted) return;

        setUser(currentUser.data.user);

        const [ownedResponse, sharedResponse, mySharesResponse] =
            await Promise.all([
            api.get("/documents/", { timeout: 12000 }),
            api.get("/documents/shared", { timeout: 12000 }),
            api.get("/documents/my-shares", { timeout: 12000 }),
        ]);

        if (!mounted) return;

        setDocuments(ownedResponse.data.documents || []);
        setSharedDocuments(sharedResponse.data.documents || []);
        setMyShares(mySharesResponse.data.shares || []);
      } catch (error) {
        if (!mounted) return;

        if (error.response?.status === 401) {
          navigate("/login", { replace: true });
        } else {
          setMessage({
            type: "error",
            text: error.response?.data?.message ||
              "Unable to load your dashboard.",
          });
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    initializeDashboard();

    return () => {
      mounted = false;
    };
  }, [navigate]);

  useEffect(() => {
    if (!message.text) return undefined;
    const timeout = window.setTimeout(() => setMessage({ type: "", text: "" }), 3000);
    return () => window.clearTimeout(timeout);
  }, [message.text, message.type]);

  // Refresh document lists.
  const refreshDocuments = async () => {
    const [ownedResponse, sharedResponse] = await Promise.all([
      api.get("/documents/"),
      api.get("/documents/shared"),
    ]);

    setDocuments(ownedResponse.data.documents || []);
    setSharedDocuments(sharedResponse.data.documents || []);
  };

  // Storage statistics.
  const totalStorage = documents.reduce(
    (total, document) => total + (document.size || 0),
    0
  );

  const filteredDocuments = useMemo(() => {
    return documents.filter((document) =>
      document.originalName
        .toLowerCase()
        .includes(searchTerm.toLowerCase())
    );
  }, [documents, searchTerm]);

  const filteredSharedDocuments = useMemo(() => {
    return sharedDocuments.filter((document) =>
      document.name.toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [sharedDocuments, searchTerm]);

const filteredMyShares = useMemo(() => {
  return myShares.filter((share) => {
    const search = searchTerm.toLowerCase();

    return (
      share.documentName?.toLowerCase().includes(search) ||
      share.recipient?.name?.toLowerCase().includes(search) ||
      share.recipient?.email?.toLowerCase().includes(search)
    );
  });
}, [myShares, searchTerm]);


  // Upload document.
  const handleUpload = async (event) => {
    const file = event.target.files?.[0];

    if (!file) return;

    event.target.value = "";

    const allowedTypes = [
      "application/pdf",
      "image/jpeg",
      "image/png",
    ];

    if (!allowedTypes.includes(file.type)) {
      setMessage({
        type: "error",
        text: "Only PDF, JPEG, and PNG files are allowed.",
      });
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setMessage({
        type: "error",
        text: "File size must not exceed 10 MB.",
      });
      return;
    }

    try {
      setUploading(true);
      setMessage({ type: "", text: "" });

      const formData = new FormData();
      formData.append("file", file);

      const response = await api.post("/documents/upload", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      });

      await refreshDocuments();

      setMessage({
        type: "success",
        text: response.data.message || "Document uploaded successfully.",
      });
    } catch (error) {
      setMessage({
        type: "error",
        text: error.response?.data?.message ||
          "Unable to upload document.",
      });
    } finally {
      setUploading(false);
    }
  };

  // Open document sharing dialog.
  const openShareDialog = (document = null) => {
  setShareTarget(document || {});
  setShareDocumentId(document?._id || "");
  setShareEmail("");
  setSharePermission("view");
  setMessage({ type: "", text: "" });
};

  // Share document with a registered user.
  const handleShare = async (event) => {
  event.preventDefault();

  setMessage({ type: "", text: "" });

  if (!shareDocumentId) {
    setMessage({
      type: "error",
      text: "Please select a document to share.",
    });
    return;
  }

  if (!shareEmail.trim()) {
    setMessage({
      type: "error",
      text: "Please enter the recipient's email address.",
    });
    return;
  }

  try {
    setSharing(true);

    const response = await api.post(
      `/documents/${shareDocumentId}/share`,
      {
        email: shareEmail.trim(),
        permission: sharePermission,
      }
    );

    const sharesResponse = await api.get("/documents/my-shares");

    setMyShares(sharesResponse.data.shares || []);

    setMessage({
      type: "success",
      text: response.data.message || "Document shared successfully.",
    });

    setShareTarget(null);
    setShareDocumentId("");
    setShareEmail("");
  } catch (error) {
    setMessage({
      type: "error",
      text:
        error.response?.data?.message ||
        "Unable to share this document.",
    });
  } finally {
    setSharing(false);
  }
};

  const handleRevoke = async () => {
  if (!revokeTarget) return;
  const { documentId, shareId } = revokeTarget;
  try {
    setRevokingShareId(shareId);

    const response = await api.delete(
      `/documents/${documentId}/share/${shareId}`
    );

    setMyShares((previousShares) =>
      previousShares.map((share) =>
        share.shareId === shareId
          ? { ...share, status: "revoked" }
          : share
      )
    );

    setMessage({
      type: "success",
      text: response.data.message || "Document access revoked successfully.",
    });
    setRevokeTarget(null);
  } catch (error) {
    setMessage({
      type: "error",
      text: error.response?.data?.message ||
        "Unable to revoke document access.",
    });
  } finally {
    setRevokingShareId("");
  }
};

  // View document through the authenticated backend.
  const handleView = async (documentId) => {
    try {
      const response = await api.get(
        `/documents/${documentId}/view`,
        { responseType: "blob" }
      );

      const contentType =
        response.headers["content-type"] || "application/octet-stream";

      const fileUrl = URL.createObjectURL(
        new Blob([response.data], { type: contentType })
      );

      const link = document.createElement("a");
      link.href = fileUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(fileUrl), 60000);
    } catch (error) {
      setMessage({ type: "error", text: await getErrorMessage(error, "Unable to open this document.") });
    }
  };

  // Download document through the authenticated backend.
  const handleDownload = async (documentId, fileName) => {
    try {
      const response = await api.get(
        `/documents/${documentId}/download`,
        { responseType: "blob" }
      );

      const fileUrl = URL.createObjectURL(response.data);
      const link = document.createElement("a");

      link.href = fileUrl;
      link.download = fileName || "document";
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(fileUrl), 60000);
    } catch (error) {
      setMessage({ type: "error", text: await getErrorMessage(error, "Unable to download this document.") });
    }
  };

  // Logout.
  const handleLogout = async () => {
    try {
      setLoggingOut(true);
      await api.post("/auth/logout");
      navigate("/login", { replace: true });
    } catch {
      setLogoutConfirmOpen(false);
      setMessage({
        type: "error",
        text: "Unable to log out. Please try again.",
      });
    } finally {
      setLoggingOut(false);
    }
  };

  const handleDeleteDocument = async () => {
    if (!pendingDelete) return;
    try {
      setDeletingDocumentId(pendingDelete.id);
      const response = await api.delete(`/documents/${pendingDelete.id}`);
      setDocuments((current) => current.filter((document) => document._id !== pendingDelete.id));
      setMyShares((current) => current.filter((share) => share.documentId !== pendingDelete.id));
      setPendingDelete(null);
      setMessage({ type: "success", text: response.data.message || "Document deleted successfully." });
      refreshDocuments().catch(() => {});
      api.get("/documents/my-shares").then((response) => setMyShares(response.data.shares || [])).catch(() => {});
    } catch (error) {
      setMessage({ type: "error", text: error.response?.data?.message || "Unable to delete this document." });
    } finally {
      setDeletingDocumentId("");
    }
  };

  const changeTab = (tab) => {
    setActiveTab(tab);
    setSearchTerm("");
    setMenuOpen(false);
  };

  const loadAuditEvents = useCallback(async () => {
    try {
      const response = await api.get("/audit/events", { params: { action: auditAction || undefined, document: auditDocument || undefined, from: auditFrom || undefined, to: auditTo || undefined } });
      setAuditEvents(response.data.events || []);
    } catch (error) {
      setMessage({ type: "error", text: error.response?.data?.message || "Unable to load audit history." });
    }
  }, [auditAction, auditDocument, auditFrom, auditTo]);

  useEffect(() => { if (activeTab === "audit") loadAuditEvents(); }, [activeTab, loadAuditEvents]);

  const getFileIcon = (mimeType) => {
    return mimeType?.startsWith("image/") ? (
      <Image size={20} />
    ) : (
      <FileText size={20} />
    );
  };

  // Render document list.
  const renderDocuments = (items, isShared = false) => {
    if (items.length === 0) {
      return (
        <div className="dashboard-empty">
          <Files size={32} />
          <h3>No documents found</h3>
          <p>
            {isShared
              ? "Documents shared with you will appear here."
              : "Upload your first document to get started."}
          </p>
        </div>
      );
    }

    return (
      <div className="document-list">
        <div className="document-list-header">
          <span>Document</span>
          {isShared && <span>Shared by</span>}
          <span>Size</span>
          <span>{isShared ? "Permission" : "Uploaded"}</span>
          <span>Actions</span>
        </div>

        {items.map((document) => {
          const id = isShared ? document.documentId : document._id;
          const name = isShared ? document.name : document.originalName;
          const permission = document.permission;

          return (
            <div className="document-row" key={id}>
              <div className="document-name-cell">
                <span className="document-file-icon">
                  {getFileIcon(document.mimeType)}
                </span>
                <div>
                  <strong title={name}>{name}</strong>
                  <small>{document.mimeType}</small>
                </div>
              </div>

              {isShared && (
                <div className="document-owner-cell">
                  <strong>{document.owner?.name || "Unknown user"}</strong>
                  <small>{document.owner?.email || ""}</small>
                </div>
              )}

              <span className="document-size">
                {formatBytes(document.size)}
              </span>

              <span className="document-date">
                {isShared
                  ? permission
                  : formatDate(document.createdAt)}
              </span>

              <div className={`document-actions ${isShared ? "shared-document-actions" : ""}`}>
                <button
                  type="button"
                  title="View document"
                  onClick={() => handleView(id)}
                >
                  <Eye size={17} />
                </button>

                {(!isShared || permission === "download") && (
                  <button
                    type="button"
                    title="Download document"
                    onClick={() => handleDownload(id, name)}
                  >
                    <Download size={17} />
                  </button>
                )}

                {!isShared && (
                  <button
                    type="button"
                    title="Share document"
                    onClick={() => openShareDialog(document)}
                  >
                    <Share2 size={17} />
                  </button>
                )}
                {!isShared && <button type="button" className="delete-document-button" title="Delete document" onClick={() => setPendingDelete({ id, name })}><Trash2 size={17} /></button>}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="dashboard-loading">
        <ShieldCheck size={35} />
        <p>Opening your TrustVault...</p>
      </div>
    );
  }

  return (
    <main className="dashboard-layout">
      {/* Sidebar */}
      <aside className={`dashboard-sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="dashboard-brand">
          <ShieldCheck size={25} />
          <span>TrustVault</span>
        </div>

        <div className="sidebar-section-label">WORKSPACE</div>

        <nav className="dashboard-navigation">
          <button
            className={activeTab === "overview" ? "active" : ""}
            onClick={() => changeTab("overview")}
          >
            <LayoutDashboard size={19} />
            Overview
          </button>

          <button
            className={activeTab === "documents" ? "active" : ""}
            onClick={() => changeTab("documents")}
          >
            <Files size={19} />
            My Documents
          </button>

          <button
            className={activeTab === "shared" ? "active" : ""}
            onClick={() => changeTab("shared")}
          >
            <Users size={19} />
            Shared with me
          </button>
          <button
             className={activeTab === "my-shares" ? "active" : ""}
            onClick={() => changeTab("my-shares")}
          >
            <Share2 size={19} />
                My Shares
         </button>
          <button
            className={activeTab === "audit" ? "active" : ""}
            onClick={() => changeTab("audit")}
          >
            <Activity size={19} />
            Audit Log
          </button>
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-security">
            <LockKeyhole size={19} />
            <div>
              <strong>Private workspace</strong>
              <span>Your access is protected</span>
            </div>
          </div>

          <button className="sidebar-logout" onClick={() => setLogoutConfirmOpen(true)}>
            <LogOut size={18} />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <section className="dashboard-main">
        <header className="dashboard-topbar">
          <button
            className="dashboard-menu-button"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Toggle navigation"
          >
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>

          
            <div className="dashboard-breadcrumb">
            Workspace <span>/</span>{" "}
            {activeTab === "overview"
                ? "Overview"
                : activeTab === "documents"
                ? "My Documents"
                : activeTab === "shared"
                    ? "Shared with me"
                    : activeTab === "my-shares" ? "My Shares" : "Audit Log"}
            </div>


          <div className="dashboard-user">
            <div className="user-avatar">
              {user?.name?.charAt(0).toUpperCase() || "U"}
            </div>
            <div>
              <strong>{user?.name || "User"}</strong>
              <span>{user?.email || ""}</span>
            </div>
          </div>
        </header>

        <div className="dashboard-content">
          {message.text && !shareTarget &&  (
            <div className={`dashboard-message ${message.type}`}>
              <span>{message.text}</span>
              <button
                onClick={() => setMessage({ type: "", text: "" })}
                aria-label="Dismiss message"
              >
                <X size={17} />
              </button>
            </div>
          )}

          <div className="dashboard-heading">
            <div>
              <span className="section-label">YOUR PRIVATE ARCHIVE</span>
              
                    <h1>
                    {activeTab === "overview"
                        ? "Welcome back."
                        : activeTab === "documents"
                        ? "My Documents"
                        : activeTab === "shared"
                            ? "Shared with me"
                            : activeTab === "my-shares" ? "My Shares" : "Audit Log"}
                    </h1>

              
                    <p>
                    {activeTab === "overview"
                        ? "Everything important, in one secure place."
                        : activeTab === "documents"
                        ? "Manage and organize your uploaded documents."
                        : activeTab === "shared"
                            ? "Access documents shared with your account."
                            : activeTab === "my-shares" ? "Manage documents you've shared and control recipient access." : "Review recorded security events."}
                    </p>

            </div>

            
{activeTab !== "audit" && <button
  className="dashboard-upload-button"
  onClick={() =>
    activeTab === "my-shares"
      ? openShareDialog()
      : fileInputRef.current?.click()
  }
  disabled={activeTab !== "my-shares" && uploading}
>
  {activeTab === "my-shares" ? (
    <Share2 size={18} />
  ) : (
    <UploadCloud size={18} />
  )}

  {activeTab === "my-shares"
    ? "Share document"
    : uploading
      ? "Uploading..."
      : "Upload document"}
</button>}


            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              hidden
              onChange={handleUpload}
            />
          </div>

          {/* Overview */}
          {activeTab === "overview" && (
            <>
              <div className="dashboard-stat-grid">
                <article className="dashboard-stat">
                  <span className="stat-icon">
                    <Files size={21} />
                  </span>
                  <span className="stat-label">My documents</span>
                  <strong>{documents.length}</strong>
                  <small>Documents in your archive</small>
                </article>

                <article className="dashboard-stat">
                  <span className="stat-icon">
                    <Users size={21} />
                  </span>
                  <span className="stat-label">Shared with me</span>
                  <strong>{sharedDocuments.length}</strong>
                  <small>Documents shared by others</small>
                </article>

                <article className="dashboard-stat">
                  <span className="stat-icon">
                    <HardDrive size={21} />
                  </span>
                  <span className="stat-label">Storage used</span>
                  <strong>{formatBytes(totalStorage)}</strong>
                  <small>Total size of your uploads</small>
                </article>
              </div>

              <section className="dashboard-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Recent documents</h2>
                    <p>Your latest uploaded documents</p>
                  </div>

                  <button
                    className="panel-link"
                    onClick={() => changeTab("documents")}
                  >
                    View all <ArrowUpRight size={15} />
                  </button>
                </div>

                {renderDocuments(documents.slice(0, 5))}
              </section>

              <section className="dashboard-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Shared with me</h2>
                    <p>Documents others have shared with you</p>
                  </div>

                  <button
                    className="panel-link"
                    onClick={() => changeTab("shared")}
                  >
                    View all <ArrowUpRight size={15} />
                  </button>
                </div>

                {renderDocuments(sharedDocuments.slice(0, 5), true)}
              </section>
            </>
          )}

          {/* My Documents */}
          {activeTab === "documents" && (
            <section className="dashboard-panel">
              <div className="panel-heading">
                <div>
                  <h2>Your archive</h2>
                  <p>{documents.length} documents stored</p>
                </div>

                <div className="document-search">
                  <Search size={17} />
                  <input
                    type="search"
                    placeholder="Search documents..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
              </div>

              {renderDocuments(filteredDocuments)}
            </section>
          )}

          {/* Shared Documents */}
          {activeTab === "shared" && (
            <section className="dashboard-panel">
              <div className="panel-heading">
                <div>
                  <h2>Received documents</h2>
                  <p>{sharedDocuments.length} documents shared with you</p>
                </div>

                <div className="document-search">
                  <Search size={17} />
                  <input
                    type="search"
                    placeholder="Search documents..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
              </div>

              {renderDocuments(filteredSharedDocuments, true)}
            </section>
        )}

{/* My Shares */}
{activeTab === "my-shares" && (
  <section className="dashboard-panel">
    <div className="panel-heading">
      <div>
        <h2>Shared by you</h2>
        <p>{myShares.length} total sharing records</p>
      </div>

      <div className="document-search">
        <Search size={17} />
        <input
          type="search"
          placeholder="Search documents or recipients..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>
    </div>

    {filteredMyShares.length === 0 ? (
      <div className="dashboard-empty">
        <Share2 size={32} />
        <h3>No shares found</h3>
        <p>
          Documents you share with other users will appear here.
        </p>
      </div>
    ) : (
      <div className="my-shares-list">
        <div className="my-shares-header">
          <span>Document</span>
          <span>Recipient</span>
          <span>Permission</span>
          <span>Shared date</span>
          <span>Status</span>
          <span>Action</span>
        </div>

        {filteredMyShares.map((share) => (
          <div className="my-shares-row" key={share.shareId}>
            <div className="my-share-document">
              <FileText size={19} />
              <strong>{share.documentName}</strong>
            </div>

            <div className="my-share-recipient">
              <strong>
                {share.recipient?.name || "Unavailable"}
              </strong>
              <small>
                {share.recipient?.email || "Recipient unavailable"}
              </small>
            </div>

            <span className="my-share-permission">
              {share.permission === "view"
                ? "View only"
                : "View & download"}
            </span>

            <span className="my-share-date">
              {formatDate(share.sharedAt)}
            </span>

            <span className={`share-status ${share.status}`}>
              {share.status}
            </span>

            <div className="share-row-actions">
              <button
                className="revoke-access-button"
                disabled={share.status !== "active" || revokingShareId === share.shareId || !share.documentId}
                onClick={() => setRevokeTarget({ documentId: share.documentId, shareId: share.shareId, recipient: share.recipient?.name || "this user", documentName: share.documentName })}
              >
                {revokingShareId === share.shareId
                  ? "Revoking..."
                  : share.status === "active"
                    ? "Revoke access"
                    : share.status === "deleted" ? "Deleted" : "Revoked"}
              </button>
            </div>
          </div>
        ))}
      </div>
    )}
  </section>
)}

{activeTab === "audit" && (
  <section className="dashboard-panel">
    <div className="panel-heading"><div><h2>Audit history</h2><p>Actual events recorded in TrustVault</p></div></div>
    <div className="audit-filters">
      <input value={auditDocument} onChange={(e) => setAuditDocument(e.target.value)} placeholder="Search document name or ID" />
      <select value={auditAction} onChange={(e) => setAuditAction(e.target.value)}><option value="">All actions</option>{["UPLOAD", "SHARE", "VIEW", "DOWNLOAD", "REVOKE", "DELETE", "DENIED_ACCESS"].map((action) => <option key={action} value={action}>{action.replaceAll("_", " ")}</option>)}</select>
      <label>From <input type="date" value={auditFrom} onChange={(e) => setAuditFrom(e.target.value)} /></label>
      <label>To <input type="date" value={auditTo} onChange={(e) => setAuditTo(e.target.value)} /></label>
    </div>
    {auditEvents.length ? <div className="audit-table-scroll">
      <table className="audit-table">
        <thead>
          <tr>
            <th scope="col">Timestamp</th>
            <th scope="col">Actor</th>
            <th scope="col">Action</th>
            <th scope="col">Target</th>
            <th scope="col">Outcome</th>
          </tr>
        </thead>
        <tbody>
          {auditEvents.map((event) => {
            const action = event.action === "DENIED_ACCESS"
              ? event.attemptedAction || "DENIED_ACCESS"
              : event.action;
            const actionLabels = {
              LOGIN: "Login",
              UPLOAD: "Upload",
              SHARE: "Share",
              REVOKE: "Revoke",
              VIEW: "View",
              DOWNLOAD: "Download",
              DELETE: "Delete",
              DENIED_ACCESS: "Access denied",
            };
            const denied = event.action === "DENIED_ACCESS";
            const timestamp = new Date(event.timestamp);

            return (
              <tr key={event.id}>
                <td><time dateTime={timestamp.toISOString()}>{timestamp.toLocaleString()}</time></td>
                <td>
                  <div className="audit-table-actor">
                    <strong>{event.actor?.name || "Unknown user"}</strong>
                    <small>{event.actor?.email || ""}</small>
                  </div>
                </td>
                <td>{actionLabels[action] || action.replaceAll("_", " ")}</td>
                <td>{event.action === "LOGIN" ? "TrustVault account" : event.document?.name || "—"}</td>
                <td><span className={`audit-outcome ${denied ? "denied" : "success"}`}>{denied ? "Denied" : "Success"}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div> : <div className="dashboard-empty"><Activity size={30} /><h3>No audit events found</h3><p>Events will appear here after recorded activity.</p></div>}
  </section>
)}

        </div>
      </section>

      {/* Mobile sidebar backdrop */}
      {menuOpen && (
        <button
          className="dashboard-backdrop"
          onClick={() => setMenuOpen(false)}
          aria-label="Close navigation"
        />
      )}

      {/* Share dialog */}
      {logoutConfirmOpen && <div className="share-modal-overlay" onClick={() => !loggingOut && setLogoutConfirmOpen(false)}><section className="share-modal confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="signout-title" onClick={(event) => event.stopPropagation()}><div className="share-modal-heading"><div><span className="section-label">TRUSTVAULT</span><h2 id="signout-title">Sign out?</h2><p>Are you sure you want to sign out of your account?</p></div><button type="button" onClick={() => setLogoutConfirmOpen(false)} aria-label="Close confirmation" disabled={loggingOut}><X size={20} /></button></div><div className="confirm-dialog-actions"><button type="button" className="confirm-cancel" onClick={() => setLogoutConfirmOpen(false)} disabled={loggingOut}>Cancel</button><button type="button" className="confirm-primary" onClick={handleLogout} disabled={loggingOut}>{loggingOut ? "Signing out..." : "Sign out"}</button></div></section></div>}
      {revokeTarget && <div className="share-modal-overlay" onClick={() => !revokingShareId && setRevokeTarget(null)}><section className="share-modal confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="revoke-title" onClick={(event) => event.stopPropagation()}><div className="share-modal-heading"><div><span className="section-label">ACCESS CONTROL</span><h2 id="revoke-title">Revoke access?</h2><p>{revokeTarget.recipient} will no longer be able to access “{revokeTarget.documentName}”.</p></div><button type="button" onClick={() => setRevokeTarget(null)} aria-label="Close confirmation" disabled={Boolean(revokingShareId)}><X size={20} /></button></div><div className="confirm-dialog-actions"><button type="button" className="confirm-cancel" onClick={() => setRevokeTarget(null)} disabled={Boolean(revokingShareId)}>Keep access</button><button type="button" className="confirm-danger" onClick={handleRevoke} disabled={Boolean(revokingShareId)}>{revokingShareId ? "Revoking..." : "Revoke access"}</button></div></section></div>}
      {pendingDelete && <div className="share-modal-overlay" onClick={() => !deletingDocumentId && setPendingDelete(null)}><section className="share-modal confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-title" onClick={(event) => event.stopPropagation()}><div className="share-modal-heading"><div><span className="section-label">DOCUMENT CONTROL</span><h2 id="delete-title">Delete document?</h2><p>“{pendingDelete.name}” will be removed from your archive and private storage.</p></div><button type="button" onClick={() => setPendingDelete(null)} aria-label="Close confirmation" disabled={Boolean(deletingDocumentId)}><X size={20} /></button></div><div className="confirm-dialog-actions"><button type="button" className="confirm-cancel" onClick={() => setPendingDelete(null)} disabled={Boolean(deletingDocumentId)}>Cancel</button><button type="button" className="confirm-danger" onClick={handleDeleteDocument} disabled={Boolean(deletingDocumentId)}>{deletingDocumentId ? "Deleting..." : "Delete document"}</button></div></section></div>}
      
{/* Share dialog */}
{shareTarget && (
  <div
    className="share-modal-overlay"
    onClick={() => setShareTarget(null)}
  >
    <div
      className="share-modal"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="share-modal-heading">
        <div>
          <span className="section-label">CONTROLLED ACCESS</span>
          <h2>Share document</h2>
          <p>
            Select a document and choose who can access it.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShareTarget(null)}
          aria-label="Close dialog"
        >
          <X size={20} />
        </button>
      </div>

      <form onSubmit={handleShare}>
        {/* Error and success messages */}
        {message.text && (
          <div
            className={`dashboard-message ${message.type}`}
            role="alert"
          >
            <span>{message.text}</span>
            <button
              type="button"
              onClick={() => setMessage({ type: "", text: "" })}
              aria-label="Dismiss message"
            >
              <X size={17} />
            </button>
          </div>
        )}

        {/* Document selection */}
        <label htmlFor="shareDocument">
          Select document
        </label>

        <select
          id="shareDocument"
          value={shareDocumentId}
          onChange={(event) =>
            setShareDocumentId(event.target.value)
          }
          required
        >
          <option value="">Choose a document</option>

          {documents.map((document) => (
            <option key={document._id} value={document._id}>
              {document.originalName}
            </option>
          ))}
        </select>

        {documents.length === 0 && (
          <p className="share-modal-note">
            You don't have any documents yet. Upload a document
            before sharing.
          </p>
        )}

        {/* Recipient */}
        <label htmlFor="shareEmail">
          Recipient email address
        </label>

        <input
          id="shareEmail"
          type="email"
          placeholder="recipient@example.com"
          value={shareEmail}
          onChange={(event) => setShareEmail(event.target.value)}
          required
        />

        {/* Permission */}
        <label htmlFor="sharePermission">
          Access permission
        </label>

        <select
          id="sharePermission"
          value={sharePermission}
          onChange={(event) =>
            setSharePermission(event.target.value)
          }
        >
          <option value="view">View only</option>
          <option value="download">View and download</option>
        </select>

        <p className="share-modal-note">
          Only registered TrustVault users can receive shared
          documents. You can revoke their access at any time.
        </p>

        <button
          type="submit"
          className="auth-submit-button"
          disabled={sharing || documents.length === 0}
        >
          {sharing ? "Sharing..." : "Share document"}
          {!sharing && <ArrowUpRight size={17} />}
        </button>
      </form>
    </div>
  </div>
)}

    </main>
  );
}

export default Dashboard;
