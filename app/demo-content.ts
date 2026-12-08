export const assignment = {
  id: "a-star-v1",
  door: "search-study",
  title: "Finding the shortest route",
  edges: ["S → A costs 2", "S → B costs 1", "A → G costs 4", "B → G costs 3"],
  brief: "Starting at S, use A* to find a cheapest route to G. Explain which frontier node you choose first. Use h(S) = 4, h(A) = 4, h(B) = 3 and h(G) = 0.",
  draft: "A has f = 2 + 4 = 6. B has f = 1 + 3 = 4, so expand B first. G then has f = 4. Select G and return S → B → G at cost 4.",
  review: "Your trace uses f = g + h and stops when G is selected from the frontier. The route and total cost are correct.",
  recap: "You traced the A* frontier, compared the priorities and confirmed the cheapest route.",
  questions: [
    { prompt: "Which node is expanded immediately after S?", choices: ["A", "B", "G"], correct: 1, explanation: "B has priority 4 and A has priority 6. A* selects the lower value." },
    { prompt: "What is the cost of the returned route?", choices: ["3", "4", "6"], correct: 1, explanation: "S → B costs 1 and B → G costs 3, for a total of 4." },
    { prompt: "When does this A* trace stop?", choices: ["When G enters the frontier", "When the frontier is empty", "When G is selected"], correct: 2, explanation: "The goal test occurs on selection, after frontier priorities are compared." },
  ],
};

export const previewDoor = { id: "logic-study", title: "The Logic Room" };
