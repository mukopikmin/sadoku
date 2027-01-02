import { DocumentHeader } from "../components/DocumentHeader";
import { Alert, Box, Container, Flex, Text } from "@chakra-ui/react";
import { type RefObject, useMemo, useState } from "react";
import { useDocumentDiff } from "../hooks/useDocumentDiff";
import {
  CommentListPage,
  type GitHubReviewTarget,
} from "./comments/CommentList";
import { MarkdownPreviewPage } from "./markdown/MarkdownPreviewPage";
import { DocumentNavigation } from "../components/DocumentNavigation";
import { DocumentActionBar } from "../components/DocumentActionBar";
import { DocumentCopyButton } from "../components/DocumentCopyButton";
import { DocumentRevisionsDialog } from "../components/DocumentRevisionsDialog";
import { DocumentBreadcrumb } from "../components/DocumentBreadcrumb";
import type { StaleComment } from "../models/comment";
import type { DocumentSummary, PreviewDocument } from "../models/document";
import type { ResolvedPreviewSettings } from "../models/theme";
import type { PreviewView } from "../models/previewView";
import { useCommentNavigation } from "../hooks/useCommentNavigation";
import { createGitHubMarkdownUrlTransform } from "../markdown/githubImageUrls";
import { SuggestionApplyContext } from "../markdown/SuggestionApplyAction";
import { LocalDocumentImageContext } from "../markdown/renderers/image";

type Props = {
  document: PreviewDocument;
  documentId: number;
  documentHeaderRef?: RefObject<HTMLDivElement | null>;
  documentNavigationInHeader: boolean;
  documents?: DocumentSummary[] | null;
  githubReviewTarget?: GitHubReviewTarget;
  linkedCommentId?: number;
  memoryCount: number;
  onChangeView: (view: PreviewView) => void;
  onOpenComment?: (commentId: number) => void;
  onOpenInstructions: () => void;
  onOpenMemories: () => void;
  onOpenTags: () => void;
  onSelectDocument: (id: number) => void;
  onSelectDocuments: () => void;
  selectedDocument?: DocumentSummary;
  settings: ResolvedPreviewSettings;
  staleComments: StaleComment[];
  unresolvedCommentCount: number;
  view: PreviewView;
};
export const DocumentPreviewPage = ({
  document,
  documentId,
  documentHeaderRef,
  documentNavigationInHeader,
  documents,
  githubReviewTarget,
  linkedCommentId,
  memoryCount,
  onChangeView,
  onOpenComment,
  onOpenInstructions,
  onOpenMemories,
  onOpenTags,
  onSelectDocument,
  onSelectDocuments,
  selectedDocument,
  settings,
  staleComments,
  unresolvedCommentCount,
  view,
}: Props) => {
  const { showHtmlComments } = settings;
  const { previewRef, navigation: commentNavigation } = useCommentNavigation();
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const { githubHeadSha } = document;
  const urlTransform = useMemo(
    () =>
      githubHeadSha
        ? createGitHubMarkdownUrlTransform(documentId, githubHeadSha)
        : undefined,
    [documentId, githubHeadSha],
  );
  const diff = useDocumentDiff(
    documentId,
    document.markdown,
    document.previousMarkdown,
  );
  const changes = diff.state.status === "on" ? diff.state.changes : undefined;
  const suggestionDocumentId =
    document.canRestore && !document.deleted ? documentId : undefined;
  const documentPath =
    selectedDocument?.relativePath ?? document.fileUrl ?? document.title;
  const localDocumentId = document.fileUrl.startsWith("file:")
    ? documentId
    : undefined;
  return (
    <Container
      as="main"
      overflowAnchor="none"
      maxW="var(--preview-max-width)"
      px={{ base: "8", md: "12" }}
      pt="0"
      pb="8"
    >
      {documents && selectedDocument && (
        <DocumentBreadcrumb
          document={selectedDocument}
          documents={documents}
          onSelectDocument={onSelectDocument}
          onSelectDocuments={onSelectDocuments}
        />
      )}
      <DocumentHeader
        documentId={documentId}
        headerRef={documentHeaderRef}
        memoryCount={memoryCount}
        title={document.displayTitle}
        onOpenInstructions={onOpenInstructions}
        onOpenMemories={onOpenMemories}
        onOpenRevisions={() => setRevisionsOpen(true)}
        onOpenTags={onOpenTags}
        staleComments={staleComments}
        tags={document.tags}
        trailingAction={
          // Preserve the measured title area when controls move to the header.
          <Box
            minW="0"
            maxW="full"
            visibility={documentNavigationInHeader ? "hidden" : "visible"}
          >
            <DocumentNavigation
              onChangeView={onChangeView}
              staleCommentCount={staleComments.length}
              unresolvedCommentCount={unresolvedCommentCount}
              view={view}
            />
          </Box>
        }
      />
      <LocalDocumentImageContext.Provider value={localDocumentId}>
        <DocumentRevisionsDialog
          canRestore={document.canRestore}
          deleted={document.deleted}
          documentId={documentId}
          documentPath={documentPath}
          key={`revisions-${documentId}`}
          markdown={document.markdown}
          onOpenChange={setRevisionsOpen}
          open={revisionsOpen}
          showHtmlComments={showHtmlComments}
          theme={settings.theme === "dark" ? "dark" : "default"}
          urlTransform={urlTransform}
        />
      </LocalDocumentImageContext.Provider>
      {document.deleted && (
        <Alert.Root status="warning" mb="6">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Deleted document</Alert.Title>
            <Alert.Description>
              The original file no longer exists. A saved snapshot is being
              shown instead.
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}
      {view === "preview" ? (
        <>
          <Flex align="center" justify="flex-end" gap="3" mb="2">
            {changes && (
              <Text
                role="status"
                aria-label={`Changes since previous snapshot: ${changes.current.size} added lines, ${changes.previous.size} removed lines`}
                flex="1"
                fontSize="sm"
                color="fg.muted"
              >
                Changes since previous snapshot: +{changes.current.size} / −
                {changes.previous.size} lines
              </Text>
            )}
            <DocumentCopyButton field="body" text={document.markdown} />
          </Flex>
          <Box className="document-preview-content" ref={previewRef}>
            <LocalDocumentImageContext.Provider value={localDocumentId}>
              <SuggestionApplyContext.Provider value={suggestionDocumentId}>
                <MarkdownPreviewPage
                  linkedCommentId={linkedCommentId}
                  inlineComments={settings.inlineComments}
                  documentId={documentId}
                  documentPath={documentPath}
                  key={`${documentId}-${settings.theme}-${settings.fontScale}`}
                  markdown={document.markdown}
                  previousMarkdown={
                    diff.state.status === "on"
                      ? document.previousMarkdown
                      : undefined
                  }
                  revisionId={document.revisionId}
                  showHtmlComments={showHtmlComments}
                  theme={settings.theme === "dark" ? "dark" : "default"}
                  urlTransform={urlTransform}
                  wideLayout={settings.wideLayout}
                />
              </SuggestionApplyContext.Provider>
            </LocalDocumentImageContext.Provider>
          </Box>
          <DocumentActionBar
            commentNavigation={commentNavigation}
            diff={diff}
            key={documentId}
            markdown={document.markdown}
          />
        </>
      ) : (
        <SuggestionApplyContext.Provider value={suggestionDocumentId}>
          <CommentListPage
            documentId={documentId}
            documentDeleted={document.deleted}
            githubReviewTarget={githubReviewTarget}
            onOpenComment={onOpenComment}
          />
        </SuggestionApplyContext.Provider>
      )}
    </Container>
  );
};
