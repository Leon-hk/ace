import os
from functools import lru_cache
from time import monotonic

import boto3
from boto3.dynamodb.types import TypeDeserializer, TypeSerializer


class ConfigurationError(Exception):
    pass


@lru_cache
def aws_client(service, region, *, config=None):
    return boto3.session.Session().client(service, region_name=region, config=config)


def s3_storage():
    region = os.getenv("AWS_REGION")
    bucket = os.getenv("S3_UPLOAD_BUCKET")
    if not region or not bucket:
        raise ConfigurationError("Der PDF-Speicher ist nicht konfiguriert.")
    return aws_client("s3", region), bucket


def encode(values):
    serializer = TypeSerializer()
    return {name: serializer.serialize(value) for name, value in values.items()}


def decode(values):
    deserializer = TypeDeserializer()
    return {name: deserializer.deserialize(value) for name, value in values.items()}


def key(user_id, record_key):
    return {"userId": user_id, "recordKey": record_key}


def space_prefix(*parts):
    return "SPACE#" + "#".join(parts) + "#"


def read_item(client, table, user_id, record_key):
    result = client.get_item(
        TableName=table, Key=encode(key(user_id, record_key)), ConsistentRead=True,
    )
    return decode(result["Item"]) if "Item" in result else None


@lru_cache(maxsize=16)
def read_shared_item(client, table, user_id, record_key, cache_window):
    return read_item(client, table, user_id, record_key)


class StudyStore:
    def __init__(self):
        region = os.getenv("AWS_REGION")
        self.name = os.getenv("DYNAMODB_TABLE")
        if not region or not self.name:
            raise ConfigurationError("Die Datenbank ist nicht konfiguriert.")
        self.client = aws_client("dynamodb", region)

    def get(self, user_id, record_key):
        return read_item(self.client, self.name, user_id, record_key)

    def get_shared(self, user_id, record_key):
        # Shared course material changes infrequently. Only public content uses this cache.
        return read_shared_item(self.client, self.name, user_id, record_key, int(monotonic() // 60))

    def query(self, user_id, prefix):
        paginator = self.client.get_paginator("query")
        for page in paginator.paginate(
            TableName=self.name,
            KeyConditionExpression="userId = :user AND begins_with(recordKey, :prefix)",
            ExpressionAttributeValues=encode({":user": user_id, ":prefix": prefix}),
            ConsistentRead=True,
        ):
            for item in page["Items"]:
                yield decode(item)

    def put(self, item):
        self.client.put_item(**self.new_item(item))

    def new_item(self, item):
        return {
            "TableName": self.name,
            "Item": encode(item),
            "ConditionExpression": "attribute_not_exists(userId)",
        }

    def active_course_condition(self, user_id, course_id):
        return {
            "TableName": self.name,
            "Key": encode(key(user_id, f"COURSE#{course_id}")),
            "ConditionExpression": "attribute_exists(userId) AND (attribute_not_exists(#status) OR #status <> :deleting)",
            "ExpressionAttributeNames": {"#status": "status"},
            "ExpressionAttributeValues": encode({":deleting": "deleting"}),
        }

    def set_course_title(self, user_id, course_id, title):
        shared = course_id == "gbs"
        record_key = "COURSE_TITLE#gbs" if shared else f"COURSE#{course_id}"
        return self.client.update_item(
            TableName=self.name,
            Key=encode(key(user_id, record_key)),
            UpdateExpression="SET title = :title",
            ExpressionAttributeValues=encode({":title": title}),
            **({} if shared else {"ConditionExpression": "attribute_exists(userId)"}),
        )

    def delete(self, user_id, record_key):
        self.client.delete_item(TableName=self.name, Key=encode(key(user_id, record_key)))
