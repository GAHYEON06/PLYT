# PLYT PostgreSQL ERD v1

PostgreSQL 16에서 확인한 테이블 25개와 외래 키 40개. 선의 이름은 자식 테이블의 참조 열이다. 점선은 비식별 관계 표기이며 복합 키의 정확한 참조 순서는 [SQL](../../database/migrations/001_up.sql)을 따른다. 각 영역 밖의 테이블은 이름만 표시한다.

## 계정과 관계

```mermaid
erDiagram
    users {
        uuid id PK "필수"
        text email  "필수"
        text password_hash  "필수"
        text display_name  "필수"
        text avatar_key  "선택"
        text bio  "선택"
        timestamptz created_at  "필수"
        timestamptz deleted_at  "선택"
    }
    sessions {
        text token_hash PK "필수"
        uuid user_id FK "필수"
        timestamptz expires_at  "필수"
        timestamptz revoked_at  "선택"
    }
    friendships {
        uuid requester PK,FK "필수"
        uuid recipient PK,FK "필수"
        text state  "필수"
        timestamptz requested_at  "필수"
        timestamptz responded_at  "선택"
    }
    follows {
        uuid follower PK,FK "필수"
        uuid target PK,FK "필수"
    }
    blocks {
        uuid blocker PK,FK "필수"
        uuid target PK,FK "필수"
    }
    users ||..o{ sessions : "user_id"
    users ||..o{ friendships : "recipient"
    users ||..o{ friendships : "requester"
    users ||..o{ follows : "follower"
    users ||..o{ follows : "target"
    users ||..o{ blocks : "blocker"
    users ||..o{ blocks : "target"
```

## 방과 채팅

```mermaid
erDiagram
    rooms {
        uuid id PK,FK "필수"
        uuid owner_id FK "필수"
        text kind  "필수"
        text title  "선택"
        timestamptz created_at  "필수"
    }
    members {
        uuid room_id PK,FK "필수"
        uuid user_id PK,FK "필수"
        timestamptz joined_at  "필수"
        timestamptz left_at  "선택"
        bool banned  "필수"
    }
    invites {
        text token_hash PK "필수"
        uuid room_id FK "필수"
        uuid issuer FK "필수"
        timestamptz expires_at  "필수"
        timestamptz revoked_at  "선택"
        int4 use_limit  "필수"
        int4 used  "필수"
    }
    messages {
        int8 id PK "필수"
        uuid room_id FK "필수"
        uuid sender FK "필수"
        uuid client_id  "필수"
        text body  "필수"
        timestamptz sent_at  "필수"
        timestamptz deleted_at  "선택"
    }
    read_marks {
        uuid room_id PK,FK "필수"
        uuid user_id PK,FK "필수"
        int8 message_id FK "필수"
    }
    users ||..o{ rooms : "owner_id"
    members ||..o| rooms : "id,owner_id"
    users ||..o{ members : "user_id"
    rooms ||..o{ members : "room_id"
    members ||..o{ invites : "room_id,issuer"
    members ||..o{ messages : "room_id,sender"
    members ||..o| read_marks : "room_id,user_id"
    messages ||..o{ read_marks : "room_id,message_id"
```

## 방송과 편집

```mermaid
erDiagram
    streams {
        uuid id PK "필수"
        uuid room_id FK "필수"
        uuid host_id FK "필수"
        timestamptz started_at  "필수"
        timestamptz ended_at  "선택"
        text recording  "필수"
        int4 retention_ms  "필수"
        bool allow_effects  "필수"
    }
    viewers {
        uuid stream_id PK,FK "필수"
        uuid room_id FK "필수"
        uuid user_id PK,FK "필수"
        timestamptz joined_at  "필수"
        timestamptz left_at  "선택"
    }
    segments {
        uuid stream_id PK,FK "필수"
        int8 start_ms PK "필수"
        int8 end_ms  "필수"
        text object_key  "필수"
        timestamptz expires_at  "필수"
    }
    edits {
        uuid id PK "필수"
        uuid stream_id FK "필수"
        uuid editor FK "필수"
        int8 anchor_ms  "필수"
        int4 window_ms  "필수"
        timestamptz expires_at  "필수"
    }
    holds {
        uuid edit_id PK,FK "필수"
        uuid stream_id FK "필수"
        int8 start_ms PK,FK "필수"
    }
    members ||..o{ streams : "room_id,host_id"
    members ||..o{ viewers : "room_id,user_id"
    streams ||..o{ viewers : "stream_id,room_id"
    streams ||..o{ segments : "stream_id"
    viewers ||..o{ edits : "stream_id,editor"
    segments ||..o{ holds : "stream_id,start_ms"
    edits ||..o{ holds : "edit_id,stream_id"
```

## 클립과 공유

```mermaid
erDiagram
    clips {
        uuid id PK "필수"
        uuid edit_id FK "필수"
        uuid stream_id FK "필수"
        uuid request_id  "필수"
        int8 start_ms  "필수"
        int8 end_ms  "필수"
        text video_key  "선택"
        text thumbnail_key  "선택"
        timestamptz created_at  "필수"
        timestamptz deleted_at  "선택"
    }
    clip_jobs {
        uuid clip_id PK,FK "필수"
        text state  "필수"
        int4 attempts  "필수"
        text last_error  "선택"
        timestamptz updated_at  "필수"
    }
    shares {
        text token_hash PK "필수"
        uuid clip_id FK "필수"
        uuid stream_id FK "필수"
        uuid approved_by FK "필수"
        timestamptz expires_at  "필수"
        timestamptz revoked_at  "선택"
    }
    edits ||..o{ clips : "edit_id,stream_id"
    clips ||..o| clip_jobs : "clip_id"
    streams ||..o{ shares : "stream_id,approved_by"
    clips ||..o{ shares : "clip_id,stream_id"
```

## 참여와 커뮤니티

```mermaid
erDiagram
    interactions {
        uuid id PK "필수"
        uuid stream_id FK "필수"
        uuid actor FK "필수"
        text kind  "필수"
        jsonb payload  "필수"
        timestamptz created_at  "필수"
        timestamptz expires_at  "선택"
        timestamptz displayed_at  "선택"
    }
    missions {
        uuid id PK "필수"
        uuid stream_id FK "필수"
        uuid proposer FK "필수"
        text description  "필수"
        text success_effect  "선택"
        text failure_effect  "선택"
        text state  "필수"
        uuid judged_by FK "선택"
        timestamptz judged_at  "선택"
    }
    posts {
        uuid id PK "필수"
        uuid clip_id FK "필수"
        uuid stream_id FK "필수"
        uuid author FK "필수"
        text caption  "선택"
        text visibility  "필수"
        uuid approved_by FK "선택"
        timestamptz created_at  "필수"
        timestamptz deleted_at  "선택"
    }
    comments {
        uuid id PK "필수"
        uuid post_id FK "필수"
        uuid author FK "필수"
        text body  "필수"
        timestamptz created_at  "필수"
        timestamptz deleted_at  "선택"
    }
    likes {
        uuid post_id PK,FK "필수"
        uuid user_id PK,FK "필수"
    }
    reports {
        uuid id PK "필수"
        uuid reporter FK "필수"
        uuid post_id FK "선택"
        uuid comment_id FK "선택"
        text reason  "필수"
        timestamptz created_at  "필수"
        timestamptz resolved_at  "선택"
    }
    notifications {
        int8 id PK "필수"
        uuid recipient FK "필수"
        text kind  "필수"
        jsonb payload  "필수"
        timestamptz created_at  "필수"
        timestamptz read_at  "선택"
    }
    viewers ||..o{ interactions : "stream_id,actor"
    users |o..o{ missions : "judged_by"
    viewers ||..o{ missions : "stream_id,proposer"
    streams |o..o{ posts : "stream_id,approved_by"
    viewers ||..o{ posts : "stream_id,author"
    clips ||..o{ posts : "clip_id,stream_id"
    users ||..o{ comments : "author"
    posts ||..o{ comments : "post_id"
    users ||..o{ likes : "user_id"
    posts ||..o{ likes : "post_id"
    users ||..o{ reports : "reporter"
    posts |o..o{ reports : "post_id"
    comments |o..o{ reports : "comment_id"
    users ||..o{ notifications : "recipient"
```
