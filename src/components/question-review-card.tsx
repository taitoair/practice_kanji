"use client";

import { useState } from "react";
import { revealCorrectAnswer } from "@/app/actions/student-results";

export type ReviewQuestion = {
  id: string;
  prompt: string;
};

type QuestionReviewCardProps = {
  question: ReviewQuestion;
  sessionId: string;
  number: number;
  selectable?: boolean;
  defaultChecked?: boolean;
};

export function QuestionReviewCard({
  question,
  sessionId,
  number,
  selectable = false,
  defaultChecked = false,
}: QuestionReviewCardProps) {
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  async function toggleAnswer() {
    if (answer !== null) {
      setAnswer(null);
      setError(null);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const result = await revealCorrectAnswer(sessionId, question.id);
      if ("error" in result) {
        setError(result.error);
      } else {
        setAnswer(result.answer);
      }
    } catch {
      setError("答えを取得できませんでした。もう一度お試しください。");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <li className="test-question">
      <span className="question-number">{String(number).padStart(2, "0")}</span>
      <div className="review-question-body">
        <p>{question.prompt}</p>
        {selectable ? (
          <label className="wrong-answer-toggle">
            <input
              defaultChecked={defaultChecked}
              name="question_ids"
              type="checkbox"
              value={question.id}
            />
            <span>間違えた問題</span>
          </label>
        ) : null}
        <div className="answer-review-row">
          <button
            aria-expanded={answer !== null}
            className="answer-toggle-button"
            disabled={isLoading}
            onClick={toggleAnswer}
            type="button"
          >
            {isLoading
              ? "答えを確認中…"
              : answer === null
                ? "答えを見る"
                : "答えを隠す"}
          </button>
          {answer !== null ? (
            <p className="revealed-answer">正解: {answer}</p>
          ) : null}
          {error ? (
            <p className="answer-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </li>
  );
}
