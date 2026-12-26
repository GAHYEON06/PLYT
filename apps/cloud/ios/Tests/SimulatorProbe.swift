#if PLYT_OAUTH_PROBE && targetEnvironment(simulator)
import Foundation

// Only copied into the separate simulator test build. No Google user, tokens
// or network connections are used in this scenario.
enum SimulatorProbe {

    static func demo(_ url: URL) -> JSON {
        let data = Data(#"""
{
  "rooms": [
    {
      "title": "금요일 게임방",
      "roomId": "r1",
      "conversationId": "r1",
      "ownerId": "simulator",
      "memberCount": 4,
      "unreadCount": 3,
      "lastMessage": "그럼 미션은 내가 보낸다",
      "lastActivityAt": "2026-12-23T08:52:00Z"
    },
    {
      "title": "대학 동기방",
      "roomId": "r2",
      "conversationId": "r2",
      "ownerId": "simulator",
      "memberCount": 4,
      "unreadCount": 1,
      "lastMessage": "내일 몇 시에 모여?",
      "lastActivityAt": "2026-12-23T07:52:00Z"
    },
    {
      "title": "랭크 같이 돌릴 방",
      "roomId": "r3",
      "conversationId": "r3",
      "ownerId": "simulator",
      "memberCount": 4,
      "unreadCount": 0,
      "lastMessage": "사진을 보냈어요",
      "lastActivityAt": "2026-12-23T06:52:00Z"
    }
  ],
  "clips": [
    {
      "title": "칼만 들고 1킬 성공",
      "clipId": "c0",
      "author": {
        "name": "민지",
        "userId": "u0"
      },
      "visibility": "public",
      "durationMs": 36000,
      "viewCount": 31000,
      "likeCount": 1204
    },
    {
      "title": "낙사 모음",
      "clipId": "c1",
      "author": {
        "name": "도윤",
        "userId": "u1"
      },
      "visibility": "public",
      "durationMs": 52000,
      "viewCount": 18000,
      "likeCount": 842
    },
    {
      "title": "막판 역전",
      "clipId": "c2",
      "author": {
        "name": "유나",
        "userId": "u2"
      },
      "visibility": "public",
      "durationMs": 74000,
      "viewCount": 9820,
      "likeCount": 511
    },
    {
      "title": "보스 한 방 컷",
      "clipId": "c3",
      "author": {
        "name": "지호",
        "userId": "u3"
      },
      "visibility": "public",
      "durationMs": 28000,
      "viewCount": 7402,
      "likeCount": 388
    }
  ],
  "lives": [
    {
      "title": "오늘은 1등 하고 잔다",
      "roomId": "r1",
      "publisher": {
        "name": "민지",
        "userId": "u0"
      },
      "liveId": "l0",
      "gameName": "게임방"
    },
    {
      "title": "마지막 한 판",
      "roomId": "r2",
      "publisher": {
        "name": "도윤",
        "userId": "u1"
      },
      "liveId": "l1",
      "gameName": "게임방"
    },
    {
      "title": "랭크 올리는 중",
      "roomId": "r3",
      "publisher": {
        "name": "유나",
        "userId": "u2"
      },
      "liveId": "l2",
      "gameName": "게임방"
    }
  ],
  "friends": [
    {
      "user": {
        "name": "민지",
        "userId": "u0"
      },
      "online": true,
      "live": {
        "title": "오늘은 1등 하고 잔다",
        "roomId": "r1",
        "publisher": {
          "name": "민지",
          "userId": "u0"
        },
        "liveId": "l0",
        "gameName": "게임방"
      }
    },
    {
      "user": {
        "name": "도윤",
        "userId": "u1"
      },
      "online": true,
      "live": {
        "title": "마지막 한 판",
        "roomId": "r2",
        "publisher": {
          "name": "도윤",
          "userId": "u1"
        },
        "liveId": "l1",
        "gameName": "게임방"
      }
    },
    {
      "user": {
        "name": "유나",
        "userId": "u2"
      },
      "online": true,
      "live": null
    },
    {
      "user": {
        "name": "지호",
        "userId": "u3"
      },
      "online": true,
      "live": null
    },
    {
      "user": {
        "name": "하준",
        "userId": "u4"
      },
      "online": false,
      "live": null
    }
  ],
  "messages": [
    {
      "messageId": "m0",
      "seq": 1,
      "text": "오늘 몇 시에 해?",
      "author": {
        "name": "민지",
        "userId": "u0"
      }
    },
    {
      "messageId": "m1",
      "seq": 2,
      "text": "9시에 바로 라이브 켤게",
      "author": {
        "name": "도윤",
        "userId": "u1"
      }
    },
    {
      "messageId": "m2",
      "seq": 3,
      "text": "그럼 미션은 내가 보낸다",
      "author": {
        "userId": "simulator",
        "name": "나"
      }
    }
  ]
}
"""#.utf8)
        let source = try! JSONSerialization.jsonObject(with:data) as! JSON
        switch url.path {
        case "/api/v1/rooms":return ["items":source.list("rooms")]
        case "/api/v1/home/lives":return ["items":source.list("lives")]
        case "/api/v1/feed","/api/v1/me/clips":return ["items":source.list("clips")]
        case "/api/v1/home/clips":return ["items":Array(source.list("clips").reversed())]
        case "/api/v1/friends":return ["items":source.list("friends")]
        case "/api/v1/users/simulator":return ["followerCount":40,"followingCount":21,"totalViews":78000]
        case "/api/v1/conversations/r1/messages":
            return ["items":source.list("messages"),"readers":[["userId":"u0","lastReadSeq":3]]]
        default:return ["items":[JSON]()]
        }
    }
    static let state = "11111111-2222-4333-8444-555555555555"
    static func mark(_ label: String) throws {
        guard ["ready", "exchanged", "resumed", "monitor"].contains(label) else { throw Issue("Unexpected result") }
        let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent(label)
        try Data("ok".utf8).write(to: file, options: .atomic)
    }
    static func respond(to req: URLRequest) throws -> (Data, URLResponse) {
        let url = req.url!
        precondition(url.host == "plyt-cloud-06.vercel.app" && !req.httpShouldHandleCookies)
        let json = try req.httpBody.map { try JSONSerialization.jsonObject(with: $0) as! JSON } ?? [:]
        var headers = ["Content-Type":"application/json"]
        var data: JSON = [:]
        let cookie = req.value(forHTTPHeaderField: "Cookie")
        switch url.path {
        case "/api/v1/auth/oauth/google/start":
            precondition(req.httpMethod == "POST" && json.text("client") == "ios-online" && cookie == nil)
            var u = URLComponents(string: "https://tlztstoqrouyffmikjgq.supabase.co/auth/v1/authorize")!
            u.queryItems = [
                URLQueryItem(name: "provider", value: "google"),
                URLQueryItem(name: "redirect_to", value: "com.plyt.mobile.cloud.ios://oauth/google?state=" + state),
                URLQueryItem(name: "code_challenge_method", value: "s256"),
                URLQueryItem(name: "code_challenge", value: "test-challenge")
            ]
            data = ["authorizationUrl":u.url!.absoluteString, "state":state]
            headers["Set-Cookie"] = "plyt_oauth=fixture.flow; Secure; HttpOnly; SameSite=Strict; Path=/api/v1/auth/"
        case "/api/v1/auth/oauth/google/exchange", "/api/v1/auth/refresh":
            let exchange = url.path.hasSuffix("exchange")
            precondition(req.httpMethod == "POST")
            if exchange {
                precondition(json.text("state") == state && json.text("code") == "test-code")
                precondition(cookie == "plyt_oauth=fixture.flow")
            } else {
                let page = ProcessInfo.processInfo.environment["PLYT_PAGE"]
                precondition(cookie == (page == nil ? "plyt=exchanged-refresh" : "plyt=resumed-refresh"))
            }
            let tag = exchange ? "exchanged" : "resumed"
            data = ["accessToken":tag, "me":["user":["name":"PLYT Test","userId":"simulator"]]]
            headers["Set-Cookie"] = "plyt=" + tag + "-refresh; Secure; HttpOnly; SameSite=Strict; Path=/api/v1/auth/"
        default:
            precondition(["Bearer exchanged", "Bearer resumed"].contains(req.value(forHTTPHeaderField: "Authorization") ?? ""))
            data = demo(url)
        }
        return (try JSONSerialization.data(withJSONObject:["ok":true, "data":data]),
                HTTPURLResponse(url:url,statusCode:200,httpVersion:"HTTP/1.1",headerFields:headers)!)
    }
}
#endif
