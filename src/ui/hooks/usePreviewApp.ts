import { useDisclosure } from "@chakra-ui/react";
import { useEffect, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { PreviewView } from "../models/previewView";
import { useHotReload } from "./useHotReload";
import { useConnection } from "./useConnection";
import { reportConnection } from "../api/connection";
import { isSyncEnabled, connectPreviewKeepAlive } from "../api/hotReload";
import { useCommentsQuery } from "./useComments";
import {
  useDirectoryStatusQuery,
  useDocumentsQuery,
  usePreviewDocumentQuery,
  useReloadDocuments,
} from "./useDocuments";
import { useMemoriesQuery } from "./useMemories";
import { usePreviewSettings } from "./usePreviewSettings";
import { useScrollPosition } from "./useScrollPosition";
import { useCollapsedDocumentHeader } from "./useCollapsedDocumentHeader";
import { usePreviewRoute } from "./usePreviewRoute";
import { isUnresolvedComment } from "../models/comment";
import { useSessionQuery } from "./useSession";
import { refreshPullRequest } from "../api/session";
import { useAsyncAction } from "./useAsyncAction";
import { toaster } from "../components/ui/toaster";
import { useDocumentCreator } from "./useDocumentCreator";

export const usePreviewApp = () => {
  const tagsTriggerRef = useRef<HTMLButtonElement>(null);
  const globalInstructionsTriggerRef = useRef<HTMLButtonElement>(null);
  const {
    documentId: selectedDocumentId,
    isDocumentList,
    hash,
    pathname,
    rawDocumentId,
    view,
  } = usePreviewRoute();
  const navigate = useNavigate();
  const documentCreator = useDocumentCreator((id) => {
    void navigate({
      to: "/documents/$documentId",
      params: { documentId: String(id) },
    });
  });
  const documentsQuery = useDocumentsQuery();
  const refetchDocuments = documentsQuery.refetch;
  const documentsReload = useReloadDocuments();
  const sessionQuery = useSessionQuery();
  const reload = useAsyncAction();
  const directoryStatusQuery = useDirectoryStatusQuery();
  const directoryStatus = directoryStatusQuery.data;
  const documents = documentsQuery.data;
  const directoryMode = documents !== null && documents !== undefined;
  const shouldLoadDocument =
    documents !== undefined &&
    (!directoryMode || selectedDocumentId !== undefined);
  const documentQuery = usePreviewDocumentQuery(
    selectedDocumentId,
    shouldLoadDocument,
  );
  const commentsQuery = useCommentsQuery(
    selectedDocumentId,
    shouldLoadDocument,
  );
  const memoriesQuery = useMemoriesQuery(
    selectedDocumentId,
    shouldLoadDocument,
  );
  const targetComment = commentsQuery.data?.comments.find(
    (comment) =>
      hash === `comment-${comment.id}` &&
      comment.state !== "stale" &&
      comment.currentSource?.state === "available",
  );
  const saveScrollPosition = useScrollPosition(
    selectedDocumentId,
    view,
    Boolean(documentQuery.data && commentsQuery.data),
    view === "preview" ? targetComment?.startLine : undefined,
  );
  const { collapsed, documentHeaderRef, headerRef } =
    useCollapsedDocumentHeader(
      selectedDocumentId,
      Boolean(documentQuery.data && commentsQuery.data),
      view,
    );
  const settingsDisclosure = useDisclosure();
  const instructionsDisclosure = useDisclosure();
  const globalInstructionsDisclosure = useDisclosure();
  const memoriesDisclosure = useDisclosure();
  const tagsDisclosure = useDisclosure();
  const documentTagsDisclosure = useDisclosure();
  const connectionLost = useConnection();
  const {
    changeCodeWrapMode,
    changeDirectoryLimits,
    changeExcludedDirectories,
    changeFontScale,
    changeMarkdownExtensions,
    changeShowHighlightBoundaries,
    changeShowHtmlComments,
    changeThemeMode,
    changeWideLayout,
    changeWideTables,
    changeInlineComments,
    retrySettings,
    state: settingsState,
  } = usePreviewSettings();
  const settings = settingsState.settings;
  const { clearReloadAvailable, reloadAvailable } =
    useHotReload(selectedDocumentId);
  const settingsActions = {
    onCodeWrapModeChange: changeCodeWrapMode,
    onDirectoryLimitsChange: changeDirectoryLimits,
    onExcludedDirectoriesChange: changeExcludedDirectories,
    onFontScaleChange: changeFontScale,
    onMarkdownExtensionsChange: changeMarkdownExtensions,
    onRetry: retrySettings,
    onShowHighlightBoundariesChange: changeShowHighlightBoundaries,
    onShowHtmlCommentsChange: changeShowHtmlComments,
    onThemeModeChange: changeThemeMode,
    onWideLayoutChange: changeWideLayout,
    onWideTablesChange: changeWideTables,
    onInlineCommentsChange: changeInlineComments,
  };

  useEffect(
    () =>
      connectPreviewKeepAlive({
        onConnectionLost: () => reportConnection(true),
        onConnectionRestored: () => reportConnection(false),
        onDocumentsChanged: () => {
          void refetchDocuments();
        },
      }),
    [refetchDocuments],
  );

  const changeView = (nextView: PreviewView) => {
    if (nextView === view || selectedDocumentId === undefined) return;
    saveScrollPosition();
    void navigate({
      to:
        nextView === "comments"
          ? "/documents/$documentId/comments"
          : "/documents/$documentId",
      params: { documentId: String(selectedDocumentId) },
    });
  };

  const openComment = (commentId: number) => {
    if (selectedDocumentId === undefined) return;
    saveScrollPosition();
    void navigate({
      to: "/documents/$documentId",
      params: { documentId: String(selectedDocumentId) },
      hash: `comment-${commentId}`,
    });
  };

  const selectDocument = (id: number) => {
    saveScrollPosition();
    void navigate({
      to: "/documents/$documentId",
      params: { documentId: String(id) },
    });
  };

  const selectDocuments = () => {
    saveScrollPosition();
    void navigate({ to: "/" });
  };

  const reloadPreview = async () => {
    await reload.run(
      async () => {
        if (!isSyncEnabled()) {
          if (sessionQuery.data?.pullRequest) await refreshPullRequest();
          await Promise.all([
            documentsQuery.refetch(),
            directoryStatusQuery.refetch(),
            sessionQuery.refetch(),
          ]);
        }
        if (selectedDocumentId === undefined) return;
        const [documentResult, commentsResult] = await Promise.all([
          documentQuery.refetch(),
          commentsQuery.refetch(),
        ]);
        if (documentResult.isSuccess && commentsResult.isSuccess) {
          clearReloadAvailable();
        }
      },
      (error) => {
        toaster.create({
          type: "error",
          title: "Could not reload preview",
          description: error instanceof Error ? error.message : String(error),
          closable: true,
        });
      },
    );
  };

  useEffect(() => {
    if (
      !isDocumentList &&
      documents !== undefined &&
      (!rawDocumentId ||
        !documents?.some((item) => item.id === selectedDocumentId))
    ) {
      globalThis.document.title = "Not Found — Sadoku";
    } else if (pathname === "/") {
      globalThis.document.title = "Documents — Sadoku";
    } else if (documentQuery.data) {
      globalThis.document.title =
        view === "comments"
          ? `Comments — ${documentQuery.data.title} — Sadoku`
          : `${documentQuery.data.title} — Sadoku`;
    }
  }, [
    documentQuery.data,
    pathname,
    view,
    isDocumentList,
    rawDocumentId,
    documents,
    selectedDocumentId,
  ]);

  useEffect(() => {
    if (directoryStatus?.state === "ready") void refetchDocuments();
  }, [directoryStatus?.state, refetchDocuments]);

  const dialogProps = {
    globalInstructions: globalInstructionsDisclosure,
    globalInstructionsTriggerRef,
    documentInstructions: instructionsDisclosure,
    documentMemories: memoriesDisclosure,
    documentTagsDialog: documentTagsDisclosure,
    settingsState,
    settingsActions,
    settingsDialog: settingsDisclosure,
    tagsDialog: tagsDisclosure,
    tagsTriggerRef,
  };
  const headerActions = {
    connectionLost,
    onOpenGlobalInstructions: globalInstructionsDisclosure.onOpen,
    globalInstructionsTriggerRef,
    onOpenSettings: settingsDisclosure.onOpen,
    onOpenTags: tagsDisclosure.onOpen,
    onReloadPreview: reloadPreview,
    tagsTriggerRef,
  };

  if (documentsQuery.isPending) return { status: "loading" as const };
  if (documentsQuery.error && documents === undefined)
    return { status: "error" as const, message: String(documentsQuery.error) };
  const selectedDocument = documents?.find(
    (item) => item.id === selectedDocumentId,
  );
  if (!isDocumentList && (!rawDocumentId || !selectedDocument))
    return { status: "not-found" as const };
  const isLocalDirectory =
    Boolean(directoryStatus) || sessionQuery.data?.canCreateDocuments === true;
  const reloadList = isLocalDirectory
    ? () => documentsReload.mutate()
    : reloadPreview;
  const fetchingList =
    documentsQuery.isFetching ||
    directoryStatusQuery.isFetching ||
    sessionQuery.isFetching;
  const listHeader = {
    ...headerActions,
    reloadAvailable:
      !isSyncEnabled() &&
      (!isDocumentList || Boolean(sessionQuery.data?.pullRequest)),
    reloading: reload.state.status === "pending" || fetchingList,
    title: selectedDocument?.relativePath ?? "Documents",
  };
  if (selectedDocumentId === undefined)
    return {
      status: "list" as const,
      dialogs: dialogProps,
      header: listHeader,
      creator: documentCreator,
      page: {
        directoryStatus,
        documents: documents!,
        onSelectDocument: selectDocument,
        pullRequest: sessionQuery.data?.pullRequest,
        reload:
          isLocalDirectory || !isSyncEnabled()
            ? {
                onClick: reloadList,
                disabled: directoryStatus?.state === "loading" || fetchingList,
                pending:
                  documentsReload.isPending ||
                  (!isLocalDirectory && fetchingList),
              }
            : undefined,
        onCreateDocument:
          sessionQuery.data?.canCreateDocuments &&
          directoryStatus?.state !== "loading" &&
          directoryStatus?.state !== "error"
            ? documentCreator.open
            : undefined,
      },
    };
  if (!documentQuery.data || !commentsQuery.data) {
    const error = documentQuery.error ?? commentsQuery.error;
    const page = {
      documents,
      onSelectDocument: selectDocument,
      onSelectDocuments: selectDocuments,
      selectedDocument,
    };
    return error
      ? {
          status: "document-error" as const,
          dialogs: dialogProps,
          header: listHeader,
          page: { ...page, error },
        }
      : {
          status: "document-loading" as const,
          dialogs: dialogProps,
          header: listHeader,
          page: { ...page, error: null },
        };
  }
  const { comments } = commentsQuery.data;
  const document = documentQuery.data;
  const pullRequest = sessionQuery.data?.pullRequest;
  const staleComments = comments.filter((comment) => comment.state === "stale");
  const unresolvedCommentCount = comments.filter(isUnresolvedComment).length;
  return {
    status: "document" as const,
    dialogs: {
      ...dialogProps,
      documentId: selectedDocumentId,
      documentTags: document.tags,
    },
    header: {
      ...headerActions,
      collapsedDocument: collapsed
        ? { title: document.displayTitle }
        : undefined,
      fileUrl: document.fileUrl,
      documentNavigation: collapsed
        ? {
            onChangeView: changeView,
            staleCommentCount: staleComments.length,
            unresolvedCommentCount,
            view,
          }
        : undefined,
      headerRef,
      reloadAvailable: reloadAvailable || !isSyncEnabled(),
      reloading:
        reload.state.status === "pending" ||
        documentQuery.isFetching ||
        commentsQuery.isFetching,
      title: document.title,
    },
    page: {
      document,
      documentId: selectedDocumentId,
      documentHeaderRef,
      documentNavigationInHeader: collapsed,
      documents,
      githubReviewTarget:
        pullRequest && selectedDocument
          ? {
              pullRequestUrl: pullRequest.url,
              relativePath: selectedDocument.relativePath,
            }
          : undefined,
      memoryCount: memoriesQuery.data?.length ?? 0,
      onChangeView: changeView,
      onOpenComment: openComment,
      linkedCommentId: targetComment?.id,
      onOpenInstructions: instructionsDisclosure.onOpen,
      onOpenMemories: memoriesDisclosure.onOpen,
      onOpenTags: documentTagsDisclosure.onOpen,
      onSelectDocument: selectDocument,
      onSelectDocuments: selectDocuments,
      selectedDocument,
      settings,
      staleComments,
      unresolvedCommentCount,
      view,
    },
  };
};
