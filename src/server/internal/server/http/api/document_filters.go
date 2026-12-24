package api

import (
	"context"
	"math"

	"connectrpc.com/connect"
	pb "github.com/mukopikmin/sadoku/internal/gen/sadoku/preview/v1"
	"github.com/mukopikmin/sadoku/internal/server/usecase"
)

func (s *Service) ListDocumentFilters(ctx context.Context, _ *connect.Request[pb.ListDocumentFiltersRequest]) (*connect.Response[pb.ListDocumentFiltersResponse], error) {
	filters, err := s.Session.Repository.DocumentFilters(ctx)
	if err != nil {
		return nil, rpcError(err)
	}
	out := &pb.ListDocumentFiltersResponse{}
	for _, filter := range filters {
		id, err := documentWireID(filter.ID)
		if err != nil {
			return nil, err
		}
		tags, err := documentTags(filter.Tags)
		if err != nil {
			return nil, err
		}
		out.Filters = append(out.Filters, &pb.DocumentFilter{Id: id, Name: filter.Name, Query: filter.Query, Tags: tags})
	}
	return documentResponse(out), nil
}

func (s *Service) SaveDocumentFilter(ctx context.Context, req *connect.Request[pb.SaveDocumentFilterRequest]) (*connect.Response[pb.SaveDocumentFilterResponse], error) {
	var id int64
	if req.Msg.Id != nil {
		value := req.Msg.GetId()
		if value > math.MaxInt64 {
			return nil, rpcError(usecase.Fail("invalid_argument", "Filter ID must be a positive integer."))
		}
		id = int64(value)
		if err := usecase.PositiveID(id); err != nil {
			return nil, rpcError(usecase.Fail("invalid_argument", "Filter ID must be a positive integer."))
		}
	}
	tagIDs := make([]int64, len(req.Msg.TagIds))
	for i, tagID := range req.Msg.TagIds {
		if tagID > math.MaxInt64 {
			return nil, rpcError(usecase.Fail("invalid_argument", "Filter tag IDs must be positive integers."))
		}
		tagIDs[i] = int64(tagID)
	}
	savedID, err := usecase.SaveDocumentFilter(ctx, s.Session.Repository, id, req.Msg.Name, req.Msg.Query, tagIDs)
	if err != nil {
		return nil, rpcError(err)
	}
	wireID, err := documentWireID(savedID)
	if err != nil {
		return nil, err
	}
	return documentResponse(&pb.SaveDocumentFilterResponse{Id: wireID}), nil
}

func (s *Service) DeleteDocumentFilter(ctx context.Context, req *connect.Request[pb.DeleteDocumentFilterRequest]) (*connect.Response[pb.DeleteDocumentFilterResponse], error) {
	value := req.Msg.Id
	if value > math.MaxInt64 {
		return nil, rpcError(usecase.Fail("not_found", "Filter not found."))
	}
	id := int64(value)
	if err := usecase.PositiveID(id); err != nil {
		return nil, rpcError(err)
	}
	if err := s.Session.Repository.DeleteDocumentFilter(ctx, id); err != nil {
		return nil, rpcError(err)
	}
	return documentResponse(&pb.DeleteDocumentFilterResponse{}), nil
}
