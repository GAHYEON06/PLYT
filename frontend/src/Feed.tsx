import type { Data } from "./v12";

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <img
      className="glyph"
      src={`/icons/${name}.svg`}
      alt=""
      style={{ width: size, height: size }}
    />
  );
}

export function Avatar({ user }: { user: Data }) {
  return (
    <span className="avatar">
      {user.avatarUrl ? (
        <img src={user.avatarUrl} alt="" />
      ) : (
        user.name?.slice(0, 1)
      )}
    </span>
  );
}

export function Clips({
  items,
  open,
  profile,
}: {
  items: Data[];
  open: (x: Data) => void;
  profile: (x: Data) => void;
}) {
  return (
    <div className="clips">
      {items.map((x) => {
        const seconds = Math.floor(x.durationMs / 1000);
        return (
          <div key={x.clipId}>
            <button className="tile" onClick={() => open(x)}>
              <span className="thumb">
                {x.thumbnailUrl ? (
                  <img src={x.thumbnailUrl} alt="" />
                ) : (
                  <Icon name="Play" size={26} />
                )}
                {seconds > 0 && (
                  <small>
                    {Math.floor(seconds / 60)}:
                    {String(seconds % 60).padStart(2, "0")}
                  </small>
                )}
              </span>
              <b>{x.title}</b>
            </button>
            <div className="metrics">
              <button onClick={() => profile(x.author)}>{x.author.name}</button>
              {x.viewCount != null && (
                <>
                  <Icon name="Eye" size={14} />
                  {x.viewCount.toLocaleString()}
                </>
              )}
              <Icon name="Heart" size={14} />
              {x.likeCount || 0}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Lives({
  items,
  rooms,
  join,
}: {
  items: Data[];
  rooms: Data[];
  join: (x: Data) => void;
}) {
  return (
    <>
      <h2>지금 라이브 중인 친구</h2>
      {!items.length && <p>지금 방송 중인 친구가 없어요.</p>}
      <div className="lives">
        {items.map((x) => {
          const room = rooms.find((r) => r.roomId === x.roomId);
          return (
            <button key={x.liveId} className="tile" onClick={() => join(x)}>
              <span className="thumb">
                <em>LIVE</em>
                <Icon name="Gamepad3" size={36} />
              </span>
              <span className="publisher">
                <Avatar user={x.publisher} />
                <span>
                  {x.title || room?.title || "라이브"}
                  <small>{x.publisher.name}</small>
                </span>
              </span>
              {room && (
                <span className="roomTag">
                  <Icon name="MessageCircle" size={14} />
                  {room.title}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </>
  );
}
