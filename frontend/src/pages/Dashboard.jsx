
import { useEffect, useMemo, useRef, useState } from "react";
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

function Dashboard() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
 const [myShares, setMyShares] = useState([]);
const [revokingShareId, setRevokingShareId] = useState("");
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
        const currentUser = await api.get("/auth/me");

        if (!mounted) return;

        setUser(currentUser.data.user);

        const [ownedResponse, sharedResponse, mySharesResponse] =
            await Promise.all([
            api.get("/documents/"),
            api.get("/documents/shared"),
            api.get("/documents/my-shares"),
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

  const handleRevoke = async (documentId, shareId) => {
  const confirmed = window.confirm(
    "Are you sure you want to revoke this user's access?"
  );

  if (!confirmed) return;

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
      setMessage({
        type: "error",
        text: error.response?.status === 403
          ? "You do not have permission to view this document."
          : "Unable to open this document.",
      });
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
      setMessage({
        type: "error",
        text: error.response?.status === 403
          ? "You do not have download permission."
          : "Unable to download this document.",
      });
    }
  };

  // Logout.
  const handleLogout = async () => {
    try {
      await api.post("/auth/logout");
      navigate("/login", { replace: true });
    } catch (error) {
      setMessage({
        type: "error",
        text: "Unable to log out. Please try again.",
      });
    }
  };

  const changeTab = (tab) => {
    setActiveTab(tab);
    setSearchTerm("");
    setMenuOpen(false);
  };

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

              <div className="document-actions">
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
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-security">
            <LockKeyhole size={19} />
            <div>
              <strong>Private workspace</strong>
              <span>Your access is protected</span>
            </div>
          </div>

          <button className="sidebar-logout" onClick={handleLogout}>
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
                    : "My Shares"}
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
                            : "My Shares"}
                    </h1>

              
                    <p>
                    {activeTab === "overview"
                        ? "Everything important, in one secure place."
                        : activeTab === "documents"
                        ? "Manage and organize your uploaded documents."
                        : activeTab === "shared"
                            ? "Access documents shared with your account."
                            : "Manage documents you've shared and control recipient access."}
                    </p>

            </div>

            
<button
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
</button>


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

            <button
              className="revoke-access-button"
              disabled={
                share.status !== "active" ||
                revokingShareId === share.shareId ||
                !share.documentId
              }
              onClick={() =>
                handleRevoke(share.documentId, share.shareId)
              }
            >
              {revokingShareId === share.shareId
                ? "Revoking..."
                : share.status === "active"
                  ? "Revoke access"
                  : "Revoked"}
            </button>
          </div>
        ))}
      </div>
    )}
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
