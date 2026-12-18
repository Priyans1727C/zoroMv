"""Page/limit parsing and paginated response building."""

import math
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Query

from app.common.schemas import Page

# TMDB refuses page numbers above 500, so we use the same ceiling everywhere.
MAX_PAGE = 500
DEFAULT_LIMIT = 20
MAX_LIMIT = 100


@dataclass(frozen=True, slots=True)
class PageParams:
    page: int = 1
    limit: int = DEFAULT_LIMIT

    @property
    def skip(self) -> int:
        return (self.page - 1) * self.limit


def _page_params(
    page: Annotated[int, Query(ge=1, le=MAX_PAGE, description="1-based page number")] = 1,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT, description="Items per page")] = DEFAULT_LIMIT,
) -> PageParams:
    return PageParams(page=page, limit=limit)


PageDep = Annotated[PageParams, Depends(_page_params)]


def paginate[T](items: list[T], total: int, params: PageParams) -> Page[T]:
    return Page[T](
        items=items,
        page=params.page,
        limit=params.limit,
        total=total,
        total_pages=math.ceil(total / params.limit) if total else 0,
    )
