"use client";
// 수업 콘텐츠 예시 — 글자도 숫자예요(문자 코드)
// 맨 아래 「생각 쓰기」에 제출 칸이 붙어 있습니다. 채점 기준(채점/채점-기준.md)도 이 문제로 씁니다.
import { useState } from "react";
import SubmitBox from "@/components/SubmitBox";

// 콘텐츠 이름: 제출 표의 content 칸에 들어가고, 교사 화면 · 채점에서 이 이름으로 나뉩니다.
const CONTENT_NAME = "글자도 숫자예요";

// 생각 쓰기 문제
const QUESTION = "컴퓨터가 글자를 숫자로 바꾸어 저장하는 까닭을 한두 줄로 써 보세요.";

export default function CharCodePage() {
  const [text, setText] = useState("A가");
  const chars = Array.from(text).slice(0, 10);

  return (
    <article>
      <h1>{CONTENT_NAME}</h1>
      <p>
        컴퓨터는 글자를 그림처럼 그대로 저장하지 못해요. 글자마다 번호를 정해 두고(문자 코드),
        그 번호를 0과 1로 바꾸어 저장해요.
      </p>

      <h2>해 보기</h2>
      <label className="field">
        <span>글자를 넣어 보세요 (10글자까지)</span>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={10} />
      </label>

      {chars.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>글자</th>
              <th>번호(10진수)</th>
              <th>0과 1(2진수)</th>
            </tr>
          </thead>
          <tbody>
            {chars.map((ch, i) => {
              const code = ch.codePointAt(0);
              return (
                <tr key={i}>
                  <td>{ch === " " ? "(빈칸)" : ch}</td>
                  <td>{code}</td>
                  <td>{code.toString(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="muted">「A」와 「a」의 번호는 같을까요? 「가」와 「각」은 몇 차이일까요?</p>

      <h2>생각 쓰기</h2>
      <p className="question">{QUESTION}</p>
      <SubmitBox content={CONTENT_NAME} />
    </article>
  );
}
