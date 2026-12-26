"""Each OpenAPI operation ID has exactly one handler."""

from .config import routes

from . import (
    auth,
    users,
    home,
    notifications,
    rooms,
    chat,
    friends,
    assets,
    live,
    interactions,
    recording,
    missions,
    cheers,
    clips,
    community,
)

HANDLERS = {
    82: users.dispatch,
    83: rooms.dispatch,
    84: home.dispatch,
    85: rooms.dispatch,
    86: live.dispatch,
    87: live.dispatch,
    88: assets.dispatch,
    1: auth.dispatch,  # POST /auth/register
    2: auth.dispatch,  # POST /auth/login
    3: auth.dispatch,  # POST /auth/oauth/{provider}/start
    4: auth.dispatch,  # POST /auth/oauth/{provider}/exchange
    5: auth.dispatch,  # POST /auth/refresh
    6: auth.dispatch,  # POST /auth/logout
    81: auth.dispatch,  # POST /realtime/tickets
    7: users.dispatch,  # GET /me
    80: users.dispatch,  # PATCH /me
    65: users.dispatch,  # GET /me/entitlements
    8: home.dispatch,  # GET /home
    9: home.dispatch,  # GET /home/lives
    10: home.dispatch,  # GET /rooms
    11: home.dispatch,  # GET /home/clips
    20: home.dispatch,  # GET /me/deleted-rooms
    58: home.dispatch,  # GET /me/clips
    66: home.dispatch,  # GET /feed
    79: home.dispatch,  # GET /users/{userId}/clips
    12: notifications.dispatch,  # GET /notifications
    13: notifications.dispatch,  # PUT /notifications/{notificationId}/read
    14: rooms.dispatch,  # POST /rooms
    15: rooms.dispatch,  # GET /rooms/{roomId}
    16: rooms.dispatch,  # PATCH /rooms/{roomId}
    17: rooms.dispatch,  # PUT /rooms/{roomId}/owner
    18: rooms.dispatch,  # POST /rooms/{roomId}/leave
    19: rooms.dispatch,  # DELETE /rooms/{roomId}
    21: rooms.dispatch,  # POST /rooms/{roomId}/restore
    22: rooms.dispatch,  # GET /rooms/{roomId}/members
    23: rooms.dispatch,  # POST /rooms/{roomId}/invites
    24: rooms.dispatch,  # POST /rooms/{roomId}/invitations
    25: rooms.dispatch,  # POST /invites/accept
    26: rooms.dispatch,  # POST /invitations/{invitationId}/respond
    27: rooms.dispatch,  # DELETE /invitations/{invitationId}
    28: rooms.dispatch,  # DELETE /rooms/{roomId}/members/{userId}
    29: chat.dispatch,  # GET /dms
    30: chat.dispatch,  # POST /dms
    31: chat.dispatch,  # GET /conversations/{conversationId}/messages
    32: chat.dispatch,  # POST /conversations/{conversationId}/messages
    33: chat.dispatch,  # PUT /conversations/{conversationId}/read
    72: friends.dispatch,  # PUT /users/{userId}/follow
    89: friends.dispatch,  # PUT /users/{userId}/report
    73: friends.dispatch,  # PUT /users/{userId}/block
    74: friends.dispatch,  # GET /me/follows
    75: friends.dispatch,  # GET /friends
    76: friends.dispatch,  # POST /friend-invites
    77: friends.dispatch,  # POST /friend-invites/accept
    78: friends.dispatch,  # GET /users/{userId}
    47: assets.dispatch,  # POST /assets
    48: assets.dispatch,  # GET /assets/{assetId}
    49: assets.dispatch,  # PUT /me/effects
    50: assets.dispatch,  # GET /me/effects
    34: live.dispatch,  # POST /rooms/{roomId}/lives
    35: live.dispatch,  # GET /lives/{liveId}
    36: live.dispatch,  # GET /lives/{liveId}/ice
    37: live.dispatch,  # POST /lives/{liveId}/publish
    38: live.dispatch,  # POST /lives/{liveId}/view
    39: live.dispatch,  # GET /lives/{liveId}/viewers
    40: live.dispatch,  # DELETE /connections/{connectionId}
    41: live.dispatch,  # POST /lives/{liveId}/end
    51: interactions.dispatch,  # PUT /lives/{liveId}/drawing
    52: recording.dispatch,  # GET /lives/{liveId}/replay
    53: recording.dispatch,  # POST /lives/{liveId}/edits
    42: missions.dispatch,  # GET /lives/{liveId}/missions
    43: missions.dispatch,  # POST /lives/{liveId}/missions
    44: missions.dispatch,  # POST /missions/{missionId}/decision
    45: missions.dispatch,  # POST /missions/{missionId}/result
    46: cheers.dispatch,  # POST /lives/{liveId}/cheers
    54: clips.dispatch,  # DELETE /edits/{editId}
    55: clips.dispatch,  # POST /edits/{editId}/clips
    56: clips.dispatch,  # GET /clip-jobs/{jobId}
    57: clips.dispatch,  # POST /clip-jobs/{jobId}/retry
    59: community.dispatch,  # PATCH /clips/{clipId}
    60: community.dispatch,  # DELETE /clips/{clipId}
    61: community.dispatch,  # POST /rooms/{roomId}/clips
    62: community.dispatch,  # POST /clips/{clipId}/shares
    63: community.dispatch,  # DELETE /clips/{clipId}/shares/{shareId}
    64: community.dispatch,  # POST /shares/resolve
    67: community.dispatch,  # GET /clips/{clipId}
    68: community.dispatch,  # PUT /clips/{clipId}/like
    69: community.dispatch,  # GET /clips/{clipId}/comments
    70: community.dispatch,  # POST /clips/{clipId}/comments
    71: community.dispatch,  # DELETE /comments/{commentId}
}
if set(HANDLERS) != set(map(int, routes)):
    raise RuntimeError("Handler table differs from routes.json")
