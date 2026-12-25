package api

import (
	"context"
	"math"

	"connectrpc.com/connect"
	pb "github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func (s *Service) GetDocumentFilter(ctx context.Context, _ *connect.Request[pb.GetDocumentFilterRequest]) (*connect.Response[pb.GetDocumentFilterResponse], error) {
	filter, err := s.Session.Repository.DocumentFilter(ctx)
	if err != nil {
		return nil, rpcError(err)
	}
	out := &pb.GetDocumentFilterResponse{}
	if filter != nil {
		tags, err := documentTags(filter.Tags)
		if err != nil {
			return nil, err
		}
		out.Filter = &pb.DocumentFilter{Query: filter.Query, Tags: tags}
	}
	return documentResponse(out), nil
}

func (s *Service) SaveDocumentFilter(ctx context.Context, req *connect.Request[pb.SaveDocumentFilterRequest]) (*connect.Response[pb.SaveDocumentFilterResponse], error) {
	tagIDs := make([]int64, len(req.Msg.TagIds))
	for i, tagID := range req.Msg.TagIds {
		if tagID > math.MaxInt64 {
			return nil, rpcError(usecase.Fail("invalid_argument", "Filter tag IDs must be positive integers."))
		}
		tagIDs[i] = int64(tagID)
	}
	if err := usecase.SaveDocumentFilter(ctx, s.Session.Repository, req.Msg.Query, tagIDs); err != nil {
		return nil, rpcError(err)
	}
	return documentResponse(&pb.SaveDocumentFilterResponse{}), nil
}

func (s *Service) DeleteDocumentFilter(ctx context.Context, _ *connect.Request[pb.DeleteDocumentFilterRequest]) (*connect.Response[pb.DeleteDocumentFilterResponse], error) {
	if err := s.Session.Repository.DeleteDocumentFilter(ctx); err != nil {
		return nil, rpcError(err)
	}
	return documentResponse(&pb.DeleteDocumentFilterResponse{}), nil
}
