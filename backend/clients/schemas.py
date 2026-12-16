from pydantic import BaseModel, Field, field_validator

from backend.domain.models import ClientContact


class NewClient(ClientContact):
    groups: list[str] = Field(default_factory=list, max_length=40)

    @field_validator("groups")
    @classmethod
    def group_names(cls, groups):
        names = {}
        for group in groups:
            label = group.strip()
            if not label or len(label) > 60 or "," in label:
                raise ValueError("Use group names of 1–60 characters without commas.")
            names.setdefault(label.casefold(), label)
        return list(names.values())


class FavouriteSetting(BaseModel):
    favourite: bool


class DirectoryEdit(NewClient):
    version: int = Field(ge=1)
